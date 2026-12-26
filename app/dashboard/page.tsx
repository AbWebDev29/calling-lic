"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { csvCell } from "@/lib/csv";
import { displayName } from "@/lib/displayName";
import { checkExcelFile, checkExcelRows } from "@/lib/excelLimits";
import { clearSavedView, loadOpenFile, saveOpenFile } from "@/lib/savedView";
import { userError } from "@/lib/userError";
import { supabase } from "@/lib/supabaseClient";
import { useRouter } from "next/navigation";
import { ChartNoAxesCombined, House, LogOut, PhoneCall, Users, UserRoundCog } from "lucide-react";
import { normalizeLeadStatus } from "@/lib/leadStatus";
import LeadsTable from "@/components/LeadsTable";
import CallModal from "@/components/CallModal";

const Analytics = dynamic(() => import("@/components/Analytics"), {
  ssr: false,
  loading: () => (
    <div className="flex justify-center py-12">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
    </div>
  ),
});

interface Lead {
  id: number;
  agent_code: string;
  name: string;
  mobile: string;
  submanager_name?: string;
  file_id?: string | null;
  company?: string;
  leader_code?: string;
  data1?: string;
  data2?: string;
  data3?: string;
  data4?: string;
  status: string;
  source: string;
}

interface CallLog {
  id: number;
  lead_id: number;
  lead_name: string;
  company: string;
  phone: string;
  disposition: string;
  notes?: string;
  nop?: number | null;
  called_at: string;
  user_id?: string;
  file_id?: string | null;
}

interface MasterFile {
  id: string;
  manager_id: string;
  file_name: string;
  row_count: number;
  uploaded_at: string;
}

interface Viewer {
  userId: string;
  role: string;
  managerId: string;
}

type LiveChange =
  | { table: "leads" | "call_logs"; type: "DELETE"; id: number }
  | { table: "leads"; type: "UPSERT"; row: Lead }
  | { table: "call_logs"; type: "UPSERT"; row: CallLog & { manager_id?: string } };

const PAGE_SIZE = 1000;
const LOAD_TIMEOUT_MS = 20_000;
const LIVE_QUIET_MS = 400;
const LIVE_MAX_WAIT_MS = 5_000;
const LEAD_COLUMNS = "id, agent_code, name, mobile, submanager_name, file_id, leader_code, data1, data2, data3, data4, status, source";
const LOG_COLUMNS = "id, lead_id, lead_name, company, phone, disposition, notes, called_at, user_id, file_id";
const LOG_COLUMNS_WITH_NOP = `${LOG_COLUMNS}, nop`;
const FILE_COLUMNS = "id, manager_id, file_name, row_count, uploaded_at";

/** True until supabase-nop-migration.sql has been run on the database. */
const isMissingColumn = (error: unknown) =>
  ["42703", "PGRST204"].includes((error as { code?: string } | null)?.code ?? "");

function withTimeout<T>(request: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The connection timed out. Check your internet and reload the page.")), LOAD_TIMEOUT_MS);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

type Page = { data: unknown; error: unknown; count?: number | null };

/** Reads the first page with a total, then the remaining pages together. */
async function fetchAllPages<T>(fetchPage: (from: number, to: number, withCount: boolean) => PromiseLike<Page>): Promise<T[]> {
  const load = async (from: number) => {
    const { data, error, count } = await withTimeout(fetchPage(from, from + PAGE_SIZE - 1, from === 0));
    if (error) throw error;
    return { rows: (data as T[] | null) || [], count };
  };
  const first = await load(0);
  const starts: number[] = [];
  for (let from = PAGE_SIZE; from < (first.count ?? 0); from += PAGE_SIZE) starts.push(from);
  const rest = await Promise.all(starts.map(load));
  return [first, ...rest].flatMap(page => page.rows);
}

// Rows of one upload share created_at, so id keeps pages from overlapping and rows in upload order.
function fetchAllLeads(managerId: string, fileId: string | null): Promise<Lead[]> {
  return fetchAllPages<Lead>((from, to, withCount) => {
    // RLS returns only the signed-in submanager's assigned rows. Filtering by
    // manager keeps the query scoped while allowing name-based legacy matches.
    const query = supabase.from("leads").select(LEAD_COLUMNS, withCount ? { count: "exact" } : undefined).eq("manager_id", managerId);
    return (fileId ? query.eq("file_id", fileId) : query)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
  });
}

async function fetchAllCallLogs({ userId, role, managerId }: Viewer, fileId: string | null): Promise<CallLog[]> {
  const load = (columns: string) => fetchAllPages<CallLog>((from, to, withCount) => {
    const query = supabase.from("call_logs").select(columns, withCount ? { count: "exact" } : undefined)
      .eq(role === "manager" ? "manager_id" : "user_id", role === "manager" ? managerId : userId);
    return (fileId ? query.eq("file_id", fileId) : query)
      .order("called_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
  });
  try {
    return await load(LOG_COLUMNS_WITH_NOP);
  } catch (error) {
    if (!isMissingColumn(error)) throw error;
    return load(LOG_COLUMNS);
  }
}

async function fetchMasterFiles(): Promise<MasterFile[]> {
  const { data, error } = await withTimeout(supabase.from("master_files").select(FILE_COLUMNS).order("uploaded_at", { ascending: false }));
  if (error) throw error;
  return (data || []) as unknown as MasterFile[];
}

const upsertLog = (logs: CallLog[], row: CallLog) =>
  logs.some(log => log.id === row.id)
    ? logs.map(log => (log.id === row.id ? { ...log, ...row } : log))
    : [row, ...logs].sort((a, b) => Date.parse(b.called_at) - Date.parse(a.called_at) || b.id - a.id);

export default function Dashboard() {
  const [tab, setTab] = useState("leads");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [logs, setLogs] = useState<CallLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [currentLogId, setCurrentLogId] = useState<number | null>(null);
  const [returnedFromDialer, setReturnedFromDialer] = useState(false);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [userName, setUserName] = useState("");
  const [submanagers, setSubmanagers] = useState<{id:string; name:string; email:string}[]>([]);
  const [masterFiles, setMasterFiles] = useState<MasterFile[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [callPeriod, setCallPeriod] = useState<"all" | "day" | "week">("all");
  const [peopleMessage, setPeopleMessage] = useState("");
  const [peopleBusy, setPeopleBusy] = useState(false);
  const [dashboardError, setDashboardError] = useState("");
  const dialerOpenedRef = useRef(false);
  const dialerOpenedAtRef = useRef(0);
  const selectedFileIdRef = useRef<string | null>(null);
  const leadsRef = useRef<Lead[]>([]);
  const loadSeqRef = useRef(0);
  const activeLoadsRef = useRef(0);
  const router = useRouter();
  const role = viewer?.role ?? "manager";
  const submanagerByLead = useMemo(() => new Map(leads.map(lead => [lead.id, lead.submanager_name])), [leads]);
  const selectedMasterFile = masterFiles.find(file => file.id === selectedFileId) || null;
  const visibleCallLogs = logs.filter(log => {
    if (log.disposition === "Pending") return false;
    if (callPeriod === "all") return true;
    const calledAt = new Date(log.called_at);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (callPeriod === "day") return calledAt >= today;
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return calledAt >= weekStart;
  });

  useEffect(() => {
    const handleReturnToPage = () => {
      if (dialerOpenedRef.current && Date.now() - dialerOpenedAtRef.current > 1000 && document.visibilityState === "visible") {
        dialerOpenedRef.current = false;
        setReturnedFromDialer(true);
      }
    };

    document.addEventListener("visibilitychange", handleReturnToPage);
    window.addEventListener("focus", handleReturnToPage);
    return () => {
      document.removeEventListener("visibilitychange", handleReturnToPage);
      window.removeEventListener("focus", handleReturnToPage);
    };
  }, []);

  useEffect(() => { leadsRef.current = leads; }, [leads]);

  /** Loads a file's leads and calls. A newer load wins over one that is still running. */
  const loadFile = useCallback(async (who: Viewer, fileId: string | null) => {
    const seq = ++loadSeqRef.current;
    activeLoadsRef.current++;
    try {
      const [allLeads, allLogs] = await Promise.all([fetchAllLeads(who.managerId, fileId), fetchAllCallLogs(who, fileId)]);
      if (seq !== loadSeqRef.current) return null;
      setLeads(allLeads);
      setLogs(allLogs);
      return { allLeads, allLogs };
    } catch (error) {
      if (seq !== loadSeqRef.current) return null;
      throw error;
    } finally {
      activeLoadsRef.current--;
    }
  }, []);

  // Live updates. Edits to rows on screen are patched in, anything else becomes one reload.
  useEffect(() => {
    if (!viewer) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let waitingSince = 0;
    let reload = false;
    let joined = false;
    let changes: LiveChange[] = [];

    const schedule = () => {
      const now = Date.now();
      waitingSince ||= now;
      clearTimeout(timer);
      timer = setTimeout(flush, Math.max(0, Math.min(LIVE_QUIET_MS, waitingSince + LIVE_MAX_WAIT_MS - now)));
    };

    const flush = () => {
      waitingSince = 0;
      // A running load may hold older rows, so changes wait for it and are applied on top.
      if (activeLoadsRef.current > 0) { schedule(); return; }
      const fileId = selectedFileIdRef.current;
      const inFile = (row: { file_id?: string | null }) => !fileId || row.file_id === fileId;
      const known = new Set(leadsRef.current.map(lead => lead.id));
      const batch = changes;
      changes = [];
      if (reload || batch.some(change => change.type === "UPSERT" && change.table === "leads" && inFile(change.row) && !known.has(change.row.id))) {
        reload = false;
        Promise.all([loadFile(viewer, fileId), fetchMasterFiles().then(setMasterFiles)])
          .catch(error => console.error("Error refreshing workspace:", error));
        return;
      }

      const leadRows = new Map<number, Lead | null>();
      const logRows = new Map<number, CallLog | null>();
      for (const change of batch) {
        if (change.type === "DELETE") (change.table === "leads" ? leadRows : logRows).set(change.id, null);
        else if (change.table === "leads") leadRows.set(change.row.id, inFile(change.row) ? change.row : null);
        else if (viewer.role === "manager" ? change.row.manager_id === viewer.managerId : change.row.user_id === viewer.userId) {
          logRows.set(change.row.id, inFile(change.row) ? change.row : null);
        }
      }
      if ([...leadRows.keys()].some(id => known.has(id))) {
        setLeads(current => current.flatMap(lead => {
          const row = leadRows.get(lead.id);
          return row === undefined ? [lead] : row ? [{ ...lead, ...row }] : [];
        }));
      }
      if (logRows.size) {
        setLogs(current => {
          let next = current.filter(log => logRows.get(log.id) !== null);
          logRows.forEach(row => { if (row) next = upsertLog(next, row); });
          return next;
        });
      }
    };

    const requestReload = () => { reload = true; schedule(); };
    const channel = supabase.channel(`workspace-${viewer.managerId}-${viewer.role}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, payload => {
        if (payload.eventType === "INSERT") { requestReload(); return; }
        changes.push(payload.eventType === "DELETE"
          ? { table: "leads", type: "DELETE", id: payload.old.id }
          : { table: "leads", type: "UPSERT", row: payload.new as Lead });
        schedule();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "call_logs" }, payload => {
        changes.push(payload.eventType === "DELETE"
          ? { table: "call_logs", type: "DELETE", id: payload.old.id }
          : { table: "call_logs", type: "UPSERT", row: payload.new as CallLog });
        schedule();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "master_files" }, requestReload)
      .subscribe(status => {
        if (status !== "SUBSCRIBED") return;
        // Changes made while the phone was asleep or offline are not replayed.
        if (joined) requestReload();
        joined = true;
      });
    return () => { clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [viewer, loadFile]);

  // Fetch leads and logs
  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      try {
        const { data: { session } } = await withTimeout(supabase.auth.getSession());
        if (cancelled) return;
        if (!session) {
          router.push("/login");
          return;
        }
        const user = session.user;

        const [profileResult, availableFiles] = await Promise.all([
          withTimeout(supabase.from("profiles").select("role, manager_id, name").eq("id", user.id).single()),
          fetchMasterFiles(),
        ]);
        if (cancelled) return;
        if (profileResult.error) throw profileResult.error;
        const profile = profileResult.data as unknown as { role: string; manager_id: string | null; name: string | null };
        const who: Viewer = { userId: user.id, role: profile.role, managerId: profile.role === "manager" ? user.id : profile.manager_id as string };
        setViewer(who); setUserName(displayName(profile.name, user.email));
        setMasterFiles(availableFiles);
        const lastFileId = loadOpenFile(user.id);
        const activeFileId = (availableFiles.find(file => file.id === lastFileId) ?? availableFiles[0])?.id || null;
        selectedFileIdRef.current = activeFileId;
        setSelectedFileId(activeFileId);

        const [loaded] = await Promise.all([
          loadFile(who, activeFileId),
          withTimeout(supabase.from("profiles").select("id, name, email").eq("manager_id", who.managerId).eq("role", "submanager"))
            .then(({ data }) => { if (!cancelled) setSubmanagers((data || []) as {id:string; name:string; email:string}[]); }),
        ]);

        const pendingLog = loaded?.allLogs.find(log => log.disposition === "Pending" && log.user_id === user.id);
        const pendingLead = pendingLog && loaded?.allLeads.find(lead => lead.id === pendingLog.lead_id);
        if (!cancelled && pendingLog && pendingLead) {
          setSelectedLead(pendingLead);
          setCurrentLogId(pendingLog.id);
          setModalOpen(true);
          setReturnedFromDialer(true);
        }
        if (!cancelled) setLoading(false);
      } catch (error) {
        if (cancelled) return;
        console.error("Error loading workspace:", error);
        setDashboardError(userError(error, "Could not load your workspace. Check your connection and reload the page."));
        setLoading(false);
      }
    };

    fetchData();
    return () => { cancelled = true; };
  }, [router, loadFile]);

  const handleCall = async (lead: Lead) => {
    if (!lead.mobile?.trim()) {
      alert("This lead does not have a phone number yet.");
      return;
    }
    dialerOpenedRef.current = false;
    setReturnedFromDialer(false);
    setCurrentLogId(null);

    try {
      if (!viewer) throw new Error("Please sign in again before placing a call.");

      const { data, error: insertError } = await supabase
        .from("call_logs")
        .insert({
          lead_id: lead.id,
          lead_name: lead.name,
          company: lead.company || "",
          phone: lead.mobile,
          disposition: "Pending",
          notes: "",
          user_id: viewer.userId,
          manager_id: viewer.managerId,
          file_id: lead.file_id || null,
        } as never)
        .select(LOG_COLUMNS)
        .single();

      if (insertError) throw insertError;
      if (!data) throw new Error("The call could not be added to your call history.");

      const pendingCall = data as unknown as CallLog;
      setCurrentLogId(pendingCall.id);
      setLogs(current => upsertLog(current, pendingCall));
      setSelectedLead(lead);
      setModalOpen(true);

      // Open the native dialer only after the pending call record exists.
      dialerOpenedRef.current = true;
      dialerOpenedAtRef.current = Date.now();
      const dialNumber = lead.mobile.replace(/[^\d+*#,;]/g, "");
      window.location.href = `tel:${dialNumber}`;
    } catch (error) {
      console.error("Error starting call:", error);
      alert(userError(error, "Could not start this call."));
    }
  };

  const handleSaveLog = async (disposition: string, notes: string, nop: number | null) => {
    if (!selectedLead || !currentLogId) return;

    try {
      // Update the call log
      const updateLog = (values: { disposition: string; notes: string; nop?: number }) =>
        supabase.from("call_logs").update(values as never).eq("id", currentLogId);
      let savedNop = nop;
      let { error } = await updateLog(nop === null ? { disposition, notes } : { disposition, notes, nop });
      if (nop !== null && isMissingColumn(error)) {
        savedNop = null;
        ({ error } = await updateLog({ disposition, notes }));
      }

      if (error) throw error;

      // Update the lead status
      const { error: leadUpdateError } = await supabase
        .from("leads")
        .update({
          status: disposition,
        } as never)
        .eq("id", selectedLead.id);
      if (leadUpdateError) throw leadUpdateError;

      setLogs(current => current.map(log => (log.id === currentLogId ? { ...log, disposition, notes, nop: savedNop } : log)));
      setLeads(current => current.map(lead => (lead.id === selectedLead.id ? { ...lead, status: disposition } : lead)));

      setModalOpen(false);
      setSelectedLead(null);
      setCurrentLogId(null);
      setReturnedFromDialer(false);
      dialerOpenedRef.current = false;
      if (savedNop !== nop) alert("The call was saved, but the NOP was not. The database needs the NOP update first.");
    } catch (error) {
      console.error("Error saving log:", error);
      alert("Failed to save call log");
    }
  };

  const openFile = async (fileId: string | null, failure: string) => {
    if (!viewer) return;
    selectedFileIdRef.current = fileId;
    setSelectedFileId(fileId);
    saveOpenFile(viewer.userId, fileId);
    setLoading(true);
    setDashboardError("");
    try {
      // A newer load took over and will clear the spinner itself.
      if (!await loadFile(viewer, fileId)) return;
      setCallPeriod("all");
    } catch (error) {
      // Never leave the previous file's leads under the new file's name.
      setLeads([]);
      setLogs([]);
      console.error("Error loading file:", error);
      setDashboardError(userError(error, failure));
    }
    setLoading(false);
  };

  const selectMasterFile = (fileId: string) => openFile(fileId || null, "Could not load this file.");

  const handleMasterFileUploaded = (file: MasterFile) => {
    setMasterFiles(current => [file, ...current.filter(existing => existing.id !== file.id)]);
    void openFile(file.id, "Could not load the uploaded file.");
  };

  const handleCancel = async () => {
    if (currentLogId) {
      try {
        await supabase.from("call_logs").delete().eq("id", currentLogId);
      } catch (error) {
        console.error("Error deleting log:", error);
      }
    }
    setModalOpen(false);
    setSelectedLead(null);
    setCurrentLogId(null);
    setReturnedFromDialer(false);
    dialerOpenedRef.current = false;
    setLogs(current => current.filter(log => log.id !== currentLogId));
  };

  const callerName = (userId?: string) => {
    if (viewer && userId === viewer.userId) return role === "manager" ? `${userName || "Manager"} (manager)` : userName || "Me";
    const person = submanagers.find(({ id }) => id === userId);
    return person ? person.name || person.email : "Unknown";
  };

  const exportCSV = () => {
    const active = visibleCallLogs;
    const submanagerHeader = role === "manager";
    const csv = [
      ["#", "Lead Name", ...(submanagerHeader ? ["Submanager"] : []), "Company", "Phone", "Disposition", "NOP", "Notes", "Date & Time"].join(","),
      ...active.map(l =>
        [l.id, l.lead_name, ...(submanagerHeader ? [submanagerByLead.get(l.lead_id)] : []), l.company, l.phone, normalizeLeadStatus(l.disposition), l.nop, l.notes, new Date(l.called_at).toLocaleString("en-IN")].map(csvCell).join(",")
      )
    ].join("\n");

    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const fileLabel = (selectedMasterFile?.file_name || "all_files").replace(/[^a-z0-9-_]+/gi, "_");
    a.download = `call_report_${fileLabel}_${callPeriod}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleLogout = async () => {
    if (viewer) clearSavedView(viewer.userId);
    await supabase.auth.signOut();
    router.push("/login");
  };

  const TABS = [
    { id: "leads", label: "Leads", badge: leads.length, icon: Users },
    { id: "logs", label: "Call Logs", badge: logs.filter(l => l.disposition !== "Pending").length, icon: PhoneCall },
    { id: "analytics", label: "Analytics", badge: null, icon: ChartNoAxesCombined },
    ...(role === "manager" ? [{ id: "people", label: "People and Access", badge: null, icon: UserRoundCog }] : []),
  ];
  const selectedFileIndex = masterFiles.findIndex(file => file.id === selectedFileId);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
      </div>
    );
  }

  return (
    <div className="dashboard-shell min-h-screen bg-slate-50">
      {/* Modal */}
      <CallModal
        lead={selectedLead}
        isOpen={modalOpen}
        callReturnedFromDialer={returnedFromDialer}
        onClose={handleCancel}
        onSave={handleSaveLog}
      />

      {/* Header */}
      <div className="dashboard-header bg-slate-900 px-7">
        <div className="dashboard-header-inner max-w-6xl mx-auto flex items-center justify-between gap-6 py-4">
          <Link href="/" className="dashboard-brand" aria-label="LeadTrack home">
            <span className="dashboard-brand-mark">⚡</span>
            <span><strong>LeadTrack</strong><small>Lead management workspace</small></span>
          </Link>

          <nav className="dashboard-nav flex gap-1" aria-label="Workspace navigation">
            <Link href="/" className="dashboard-home-link">
              <House size={16} strokeWidth={2} aria-hidden="true" />
              <span>Home</span>
            </Link>
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`dashboard-nav-link ${tab === t.id ? "is-active" : ""}`}
              >
                <t.icon size={16} strokeWidth={2} aria-hidden="true" />
                <span>{t.label}</span>
                {t.badge !== null && (
                  <span className="dashboard-nav-badge">
                    {t.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="dashboard-account">
            <div className="dashboard-account-date">
              <span>
                {new Date().toLocaleDateString("en-IN", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
              <span className="dashboard-live"><i /> Active workspace</span>
            </div>
            <button
              onClick={handleLogout}
              className="dashboard-logout"
              aria-label="Log out"
            >
              <LogOut size={15} aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="dashboard-content max-w-6xl mx-auto px-7 py-7">
        {dashboardError && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{dashboardError}</div>}
        {tab !== "people" && (
          <section className={`${masterFiles.length > 0 ? "master-file-bar " : ""}mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4`}>
            <label htmlFor="master-file-select" className="text-sm font-bold text-slate-700">Master file</label>
            {masterFiles.length > 0 ? <>
              <button type="button" aria-label="Previous file" disabled={selectedFileIndex < 0 || selectedFileIndex >= masterFiles.length - 1} onClick={() => selectMasterFile(masterFiles[selectedFileIndex + 1]?.id)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40">←<span className="phone-hidden"> Previous file</span></button>
              <select id="master-file-select" value={selectedFileId || ""} onChange={event => selectMasterFile(event.target.value)} className="min-w-64 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium">
                {masterFiles.map(file => <option key={file.id} value={file.id}>{file.file_name} · {new Date(file.uploaded_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</option>)}
              </select>
              <button type="button" aria-label="Next file" disabled={selectedFileIndex <= 0} onClick={() => selectMasterFile(masterFiles[selectedFileIndex - 1]?.id)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-40"><span className="phone-hidden">Next file </span>→</button>
              {role === "manager" && selectedMasterFile && <span className="text-xs text-slate-500">{selectedMasterFile.row_count.toLocaleString("en-IN")} rows<span className="phone-hidden"> in file</span></span>}
            </> : <span className="text-sm text-slate-500">{role === "manager" ? "Upload a master Excel file to create a file history." : "No master files have leads assigned to you yet."}</span>}
          </section>
        )}
        {tab === "leads" && (
          <>
            <div className="dashboard-page-intro">
              <div>
                <div className="dashboard-breadcrumb"><Link href="/">Home</Link><span>/</span><strong>Leads</strong></div>
                <h1>{userName ? `${userName}’s leads` : "Leads"}</h1>
                <p>Keep your contacts organized and move every conversation forward.</p>
              </div>
              <div className="dashboard-intro-count"><Users size={16} aria-hidden="true" /><span><strong>{leads.length.toLocaleString("en-IN")}</strong> total leads</span></div>
            </div>
            <LeadsTable
              leads={leads}
              logs={logs}
              onRefresh={() => {
                if (viewer) loadFile(viewer, selectedFileId).catch(error => console.error("Error refreshing leads:", error));
              }}
              onCall={handleCall}
              canManage={role === "manager"}
              submanagers={submanagers}
              fileId={selectedFileId}
              userId={viewer?.userId}
              onFileUploaded={handleMasterFileUploaded}
            />
          </>
        )}

        {tab === "logs" && (
          <div>
            <div className="dashboard-section-heading">
              <div>
                <div className="dashboard-breadcrumb"><Link href="/">Home</Link><span>/</span><strong>Call logs</strong></div>
                <h1>Call logs</h1>
                <p>Review outcomes and follow-ups from your recent conversations.</p>
              </div>
              <button
                onClick={exportCSV}
                className="dashboard-export-button"
              >
                ↓ Export CSV
              </button>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Call history date range">
              {[{ id: "day", label: "Today" }, { id: "week", label: "This week" }, { id: "all", label: "All dates" }].map(period => (
                <button key={period.id} type="button" onClick={() => setCallPeriod(period.id as "day" | "week" | "all")} aria-pressed={callPeriod === period.id} className={`rounded-lg border px-3 py-2 text-xs font-bold ${callPeriod === period.id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-600"}`}>
                  {period.label}
                </button>
              ))}
              <span className="ml-auto text-xs text-slate-500">{selectedMasterFile?.file_name || "All files"} · {visibleCallLogs.length} calls</span>
            </div>

            <div className="table-scroll bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    {(role === "manager" ? ["Lead", "Submanager", "Company", "Phone", "Disposition", "NOP", "Notes", "Date & Time"] : ["Lead", "Company", "Phone", "Disposition", "NOP", "Notes", "Date & Time"]).map(h => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left font-bold text-slate-600 text-2xs uppercase tracking-wider"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleCallLogs.length === 0 ? (
                    <tr>
                      <td colSpan={role === "manager" ? 8 : 7} className="text-center py-12 text-slate-400">
                        <div className="text-4xl mb-2">📋</div>
                        No call logs yet
                      </td>
                    </tr>
                  ) : (
                    visibleCallLogs
                      .map((log, i) => (
                        <tr
                          key={log.id}
                          className={`${i < visibleCallLogs.length - 1 ? "border-b border-slate-100" : ""}`}
                        >
                          <td className="px-4 py-3.5 font-bold text-slate-900">{log.lead_name}</td>
                          {role === "manager" && <td className="px-4 py-3.5 text-slate-600">{submanagerByLead.get(log.lead_id) || "—"}</td>}
                          <td className="px-4 py-3.5 text-slate-600">{log.company}</td>
                          <td className="px-4 py-3.5">
                            <span className="font-mono text-2xs text-slate-900">
                              {log.phone.replace(/(\+\d{2})(\d{5})(\d{5})/, "$1 $2 $3")}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-block px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-2xs font-bold rounded-full">
                              {normalizeLeadStatus(log.disposition)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-900">{log.nop ?? "—"}</td>
                          <td className="px-4 py-3.5 text-slate-600 max-w-48">
                            <span className="block overflow-hidden text-ellipsis whitespace-nowrap">
                              {log.notes || <em className="text-slate-300">—</em>}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-slate-400 text-2xs whitespace-nowrap">
                            {new Date(log.called_at).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "analytics" && (
          <>
            <div className="dashboard-page-intro">
              <div>
                <div className="dashboard-breadcrumb"><Link href="/">Home</Link><span>/</span><strong>Analytics</strong></div>
                <h1>Analytics</h1>
                <p>See the activity and outcomes behind your lead pipeline.</p>
              </div>
            </div>
            <Analytics logs={logs} leads={leads} fileLabel={selectedMasterFile?.file_name || "All files"} callerName={callerName} onExport={exportCSV} showSubmanager={role === "manager"} />
          </>
        )}

        {tab === "people" && role === "manager" && (
          <section className="bg-white border border-slate-200 rounded-2xl p-6">
            <h1 className="text-2xl font-bold text-slate-900">People and Access</h1>
            <p className="text-sm text-slate-500 mt-2">Upload an Excel file with submanagerName, email, and password columns to create submanager accounts.</p>
            <input className="mt-5 block" type="file" accept=".xlsx,.xls,.csv" onChange={async event => {
              const input = event.currentTarget;
              const file = input.files?.[0]; if (!file) return;
              setPeopleBusy(true); setPeopleMessage("");
              try {
                checkExcelFile(file);
                const XLSX = await import("xlsx");
                const bytes = await file.arrayBuffer();
                const workbook = XLSX.read(bytes, { type: "array" });
                const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: "" });
                checkExcelRows(rows.length);
                const findColumn = (row: Record<string, unknown>, expected: string[]) => {
                  const aliases = new Set(expected.map(value => value.toLowerCase().replace(/[\s_-]/g, "")));
                  return Object.keys(row).find(column => aliases.has(column.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s_-]/g, "")));
                };
                const accounts = rows.map(row => {
                  const nameKey = findColumn(row, ["submanagerName", "name"]);
                  const emailKey = findColumn(row, ["email"]);
                  const passwordKey = findColumn(row, ["password"]);
                  return {
                    name: nameKey ? String(row[nameKey] ?? "").trim() : "",
                    email: emailKey ? String(row[emailKey] ?? "").trim() : "",
                    password: passwordKey ? String(row[passwordKey] ?? "") : "",
                  };
                });
                const invalidRows = accounts.filter(row => !row.name || !row.email || !row.password);
                const validAccounts = accounts.filter(row => row.name && row.email && row.password);
                if (!validAccounts.length) throw new Error(`No valid rows found. Use columns submanagerName, email, password. Found: ${rows[0] ? Object.keys(rows[0]).join(", ") : "an empty sheet"}.`);
                const { data: session } = await supabase.auth.getSession();
                const response = await fetch("/api/submanagers", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token || ""}` }, body: JSON.stringify({ accounts: validAccounts }) });
                const result = await response.json(); if (!response.ok) throw new Error(result.error || "Account creation failed.");
                setSubmanagers(current => [...current.filter(person => !result.people.some((created: { email: string }) => created.email.toLowerCase() === person.email.toLowerCase())), ...result.people]);
                const skipped = invalidRows.length ? ` Skipped ${invalidRows.length} incomplete row(s).` : "";
                setPeopleMessage(`Created ${result.created} account(s).${skipped}${result.errors?.length ? ` ${result.errors.length} row(s) failed: ${result.errors.join("; ")}` : ""}`);
              } catch (error) { setPeopleMessage(userError(error, "Could not process this file.")); }
              finally { setPeopleBusy(false); input.value = ""; }
            }} />
            {peopleBusy && <p className="mt-3 text-sm">Creating accounts…</p>}
            {peopleMessage && <p className="mt-3 text-sm text-indigo-700">{peopleMessage}</p>}
            <div className="mt-6 divide-y divide-slate-100">{submanagers.map(person => <div key={person.id} className="py-3 flex justify-between"><strong>{person.name}</strong><span>{person.email}</span></div>)}</div>
          </section>
        )}
      </div>
    </div>
  );
}
