"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, LogOut, PhoneCall, UserRoundCog, Users, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { normalizeLeadStatus, PENDING, type LeadStatus } from "@/lib/leadStatus";
import { formatFileDate } from "@/lib/format";
import { errorMessage, fetchCallLogs, fetchLeads, fetchMasterFiles, fetchProfile, fetchSubmanagers, type Scope } from "@/lib/workspace";
import type { CallLog, Lead, MasterFile, Person } from "@/lib/types";
import type { CallPeriod } from "./CallLogs";
import LeadsTable from "./LeadsTable";
import { LeadRowsSkeleton } from "./WorkspaceSkeleton";

const Analytics = dynamic(() => import("./Analytics"), { loading: LeadRowsSkeleton });
const CallLogs = dynamic(() => import("./CallLogs"), { loading: LeadRowsSkeleton });
const CallModal = dynamic(() => import("./CallModal"));
const PeopleAccess = dynamic(() => import("./PeopleAccess"), { loading: LeadRowsSkeleton });

type Tab = "leads" | "calls" | "analytics" | "people";
type ActiveCall = { lead: Lead; logId: number };

const REFRESH_DELAY = 800;

function periodStart(period: CallPeriod) {
  if (period === "all") return 0;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (period === "week") start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start.getTime();
}

const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

export default function Workspace({ userId }: { userId: string }) {
  const [tab, setTab] = useState<Tab>("leads");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [logs, setLogs] = useState<CallLog[]>([]);
  const [masterFiles, setMasterFiles] = useState<MasterFile[]>([]);
  const [submanagers, setSubmanagers] = useState<Person[]>([]);
  const [scope, setScope] = useState<Scope | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [returnedFromDialer, setReturnedFromDialer] = useState(false);
  const [callPeriod, setCallPeriod] = useState<CallPeriod>("all");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const dialerOpenedAt = useRef<number | null>(null);
  const callStarting = useRef(false);
  const latestLoad = useRef(0);

  // Only the newest request may write, so switching files quickly never shows an older file's rows.
  const loadRows = useCallback(async (next: Scope) => {
    const request = ++latestLoad.current;
    const [nextLeads, nextLogs] = await Promise.all([fetchLeads(next), fetchCallLogs(next)]);
    if (request !== latestLoad.current) return null;
    setLeads(nextLeads);
    setLogs(nextLogs);
    return { leads: nextLeads, logs: nextLogs };
  }, []);

  useEffect(() => {
    const start = async () => {
      try {
        const [profile, files, people] = await Promise.all([fetchProfile(userId), fetchMasterFiles(), fetchSubmanagers(userId)]);
        const initial: Scope = { userId, ...profile, fileId: files[0]?.id ?? null };
        setMasterFiles(files);
        setSubmanagers(people);
        setScope(initial);
        const rows = await loadRows(initial);
        const pending = rows?.logs.find(log => log.disposition === PENDING && log.user_id === userId);
        const lead = pending && rows?.leads.find(candidate => candidate.id === pending.lead_id);
        if (pending && lead) {
          setActiveCall({ lead, logId: pending.id });
          setReturnedFromDialer(true);
        }
      } catch (error) {
        setLoadError(errorMessage(error, "Unknown database error"));
      } finally {
        setLoading(false);
      }
    };
    void start();
  }, [userId, loadRows]);

  useEffect(() => {
    const handleReturn = () => {
      if (dialerOpenedAt.current && Date.now() - dialerOpenedAt.current > 1000 && document.visibilityState === "visible") {
        dialerOpenedAt.current = null;
        setReturnedFromDialer(true);
      }
    };
    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("focus", handleReturn);
    return () => {
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("focus", handleReturn);
    };
  }, []);

  useEffect(() => {
    if (!scope) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const [files] = await Promise.all([fetchMasterFiles(), loadRows(scope)]);
          setMasterFiles(files);
        } catch (error) {
          console.error("Could not refresh the workspace:", error);
        }
      }, REFRESH_DELAY);
    };
    // Status changes and calls patch one row. Uploads and deletes touch many rows, so they reload once.
    const channel = supabase.channel(`workspace-${scope.managerId}-${scope.role}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "leads" }, ({ new: row }) => {
        setLeads(current => current.map(lead => (lead.id === row.id ? { ...lead, ...row } : lead)));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "leads" }, refresh)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "leads" }, refresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "call_logs" }, ({ new: row }) => {
        setLogs(current => current.map(log => (log.id === row.id ? { ...log, ...row } : log)));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_logs" }, ({ new: row }) => {
        if (scope.fileId && row.file_id !== scope.fileId) return;
        setLogs(current => (current.some(log => log.id === row.id) ? current : [row as CallLog, ...current]));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "call_logs" }, ({ old: row }) => {
        setLogs(current => current.filter(log => log.id !== row.id));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "master_files" }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [scope, loadRows]);

  const leadsById = useMemo(() => new Map(leads.map(lead => [lead.id, lead])), [leads]);
  const visibleLogs = useMemo(() => {
    const start = periodStart(callPeriod);
    return logs.filter(log => log.disposition !== PENDING && new Date(log.called_at).getTime() >= start);
  }, [logs, callPeriod]);

  const isManager = scope?.role === "manager";
  const fileIndex = masterFiles.findIndex(file => file.id === scope?.fileId);

  const selectFile = async (fileId: string) => {
    if (!scope) return;
    const next = { ...scope, fileId };
    setScope(next);
    setLoading(true);
    setLoadError("");
    try {
      if (await loadRows(next)) setLoading(false);
    } catch (error) {
      setLoadError(errorMessage(error, "This file did not load."));
      setLoading(false);
    }
  };

  const handleFileUploaded = (file: MasterFile) => {
    setMasterFiles(current => [file, ...current.filter(existing => existing.id !== file.id)]);
    void selectFile(file.id);
  };

  const refreshRows = () => {
    if (scope) loadRows(scope).catch(error => setNotice(`The list did not refresh. ${errorMessage(error, "")}`));
  };

  const handleCall = useCallback(async (lead: Lead) => {
    if (!scope || !lead.mobile || callStarting.current) return;
    callStarting.current = true;
    dialerOpenedAt.current = null;
    setReturnedFromDialer(false);
    try {
      const { data, error } = await supabase
        .from("call_logs")
        .insert({
          lead_id: lead.id,
          lead_name: lead.name,
          company: "",
          phone: lead.mobile,
          disposition: PENDING,
          notes: "",
          user_id: scope.userId,
          manager_id: scope.managerId,
          file_id: lead.file_id || null,
        } as never)
        .select()
        .single();
      if (error) throw error;

      const pending = data as CallLog;
      setLogs(current => (current.some(log => log.id === pending.id) ? current : [pending, ...current]));
      setActiveCall({ lead, logId: pending.id });
      // Open the dialer only once the call record exists, so the result always has somewhere to go.
      dialerOpenedAt.current = Date.now();
      window.location.href = `tel:${lead.mobile.replace(/[^\d+*#,;]/g, "")}`;
    } catch (error) {
      setNotice(`The call did not start. ${errorMessage(error, "Try again.")}`);
    } finally {
      callStarting.current = false;
    }
  }, [scope]);

  const closeCall = () => {
    setActiveCall(null);
    setReturnedFromDialer(false);
    dialerOpenedAt.current = null;
  };

  const handleSaveCall = async (disposition: LeadStatus, notes: string) => {
    if (!activeCall) return;
    const { lead, logId } = activeCall;
    try {
      const { error: logError } = await supabase.from("call_logs").update({ disposition, notes } as never).eq("id", logId);
      if (logError) throw logError;
      const { error: leadError } = await supabase.from("leads").update({ status: disposition } as never).eq("id", lead.id);
      if (leadError) throw leadError;
      setLogs(current => current.map(log => (log.id === logId ? { ...log, disposition, notes } : log)));
      setLeads(current => current.map(row => (row.id === lead.id ? { ...row, status: disposition } : row)));
      closeCall();
    } catch (error) {
      setNotice(`The call was not saved. ${errorMessage(error, "Try again.")}`);
    }
  };

  const handleDiscardCall = async () => {
    if (!activeCall) return;
    const { logId } = activeCall;
    closeCall();
    setLogs(current => current.filter(log => log.id !== logId));
    const { error } = await supabase.from("call_logs").delete().eq("id", logId);
    if (error) setNotice(`The call was not discarded. ${error.message}`);
  };

  const exportCSV = () => {
    const header = ["#", "Lead Name", ...(isManager ? ["Submanager"] : []), "Company", "Phone", "Disposition", "Notes", "Date & Time"];
    const rows = visibleLogs.map(log => [
      log.id,
      log.lead_name,
      ...(isManager ? [leadsById.get(log.lead_id)?.submanager_name ?? ""] : []),
      log.company ?? "",
      log.phone ?? "",
      normalizeLeadStatus(log.disposition),
      log.notes ?? "",
      new Date(log.called_at).toLocaleString("en-IN"),
    ]);
    const url = URL.createObjectURL(new Blob([[header, ...rows].map(row => row.map(csvCell).join(",")).join("\n")], { type: "text/csv" }));
    const fileLabel = (masterFiles[fileIndex]?.file_name ?? "all_files").replace(/[^a-z0-9-_]+/gi, "_");
    const link = document.createElement("a");
    link.href = url;
    link.download = `call_report_${fileLabel}_${callPeriod}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { id: Tab; label: string; icon: typeof Users }[] = [
    { id: "leads", label: "Leads", icon: Users },
    { id: "calls", label: "Calls", icon: PhoneCall },
    { id: "analytics", label: "Analytics", icon: ChartNoAxesColumn },
    ...(isManager ? [{ id: "people" as const, label: "People", icon: UserRoundCog }] : []),
  ];

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="brand" data-ui="T1">LeadTrack</Link>
        <nav className="tabs" aria-label="Workspace" data-ui="T3">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); window.scrollTo(0, 0); }}>
              <Icon size={22} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        {/* The auth listener in AuthGuard sends signed-out users to the login page. */}
        <button type="button" className="logout" data-ui="T2" onClick={() => supabase.auth.signOut()}>
          <LogOut size={18} aria-hidden="true" /> Log out
        </button>
      </header>

      <main className="content">
        <h1 className="sr-only">{tabs.find(item => item.id === tab)?.label}</h1>
        {loadError && <p role="alert" className="error">Your workspace did not load: {loadError}. Check your connection and that the latest SQL has been run in Supabase.</p>}

        {tab !== "people" && masterFiles.length > 0 && (
          <div className="file-picker" data-ui="T4">
            <button type="button" className="icon-button" aria-label="Older file" disabled={fileIndex >= masterFiles.length - 1} onClick={() => selectFile(masterFiles[fileIndex + 1].id)}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <select aria-label="Master file" value={scope?.fileId ?? ""} onChange={event => selectFile(event.target.value)}>
              {masterFiles.map(file => <option key={file.id} value={file.id}>{file.file_name} ({formatFileDate(file.uploaded_at)})</option>)}
            </select>
            <button type="button" className="icon-button" aria-label="Newer file" disabled={fileIndex <= 0} onClick={() => selectFile(masterFiles[fileIndex - 1].id)}>
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </div>
        )}

        {tab === "people" && isManager ? (
          <PeopleAccess
            people={submanagers}
            onCreated={created => setSubmanagers(current => [...current.filter(person => !created.some(other => other.email.toLowerCase() === person.email.toLowerCase())), ...created])}
          />
        ) : loading ? (
          <LeadRowsSkeleton />
        ) : tab === "leads" ? (
          <LeadsTable
            leads={leads}
            logs={logs}
            onRefresh={refreshRows}
            onCall={handleCall}
            onNotice={setNotice}
            canManage={isManager}
            submanagers={submanagers}
            fileId={scope?.fileId ?? null}
            onFileUploaded={handleFileUploaded}
          />
        ) : tab === "calls" ? (
          <CallLogs
            logs={visibleLogs}
            leadsById={leadsById}
            period={callPeriod}
            onPeriodChange={setCallPeriod}
            onExport={exportCSV}
            showSubmanager={isManager}
            fileId={scope?.fileId ?? null}
          />
        ) : (
          <Analytics logs={logs} leads={leads} leadsById={leadsById} showSubmanager={isManager} />
        )}
      </main>

      {activeCall && (
        <CallModal key={activeCall.logId} lead={activeCall.lead} callReturnedFromDialer={returnedFromDialer} onClose={handleDiscardCall} onSave={handleSaveCall} />
      )}
      {notice && (
        <div className="notice" role="status" popover="manual" ref={node => { if (node && !node.matches(":popover-open")) node.showPopover(); }}>
          <span>{notice}</span>
          <button type="button" className="icon-button" aria-label="Dismiss" onClick={() => setNotice("")}><X size={20} aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}
