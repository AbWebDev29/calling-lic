"use client";

import { memo, useDeferredValue, useMemo, useRef, useState } from "react";
import { ChevronDown, Phone, Plus, Search, SlidersHorizontal, Upload, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { DEFAULT_STATUS, LEAD_STATUSES, normalizeLeadStatus, PENDING, STATUS_TONE } from "@/lib/leadStatus";
import { formatCount, formatDateTime, formatPhone } from "@/lib/format";
import { useIncremental } from "@/lib/useIncremental";
import { errorMessage } from "@/lib/workspace";
import type { CallLog, Lead, MasterFile, Person } from "@/lib/types";
import AddLeadForm from "./AddLeadForm";
import ExcelInfo from "./ExcelInfo";
import StatusPill from "./StatusPill";

type FilterColumn = "name" | "agent_code" | "mobile" | "leader_code" | "data1" | "data2" | "data3" | "data4" | "status" | "source";
type Operator = "contains" | "equals" | "greater_than" | "less_than";
type FilterCondition = { id: string; column: FilterColumn; operator: Operator; value: string };

const FILTER_COLUMNS: [FilterColumn, string][] = [
  ["name", "Name"], ["agent_code", "Agent code"], ["mobile", "Mobile"], ["leader_code", "Leader code"],
  ["data1", "Data 1"], ["data2", "Data 2"], ["data3", "Data 3"], ["data4", "Data 4"],
  ["status", "Status"], ["source", "Source"],
];
const OPERATORS: [Operator, string][] = [
  ["contains", "Contains"], ["equals", "Equals"], ["greater_than", "Greater than"], ["less_than", "Less than"],
];
const STATUS_OPTIONS = ["All", ...LEAD_STATUSES] as const;
type StatusOption = (typeof STATUS_OPTIONS)[number];

function matchesFilter(lead: Lead, { column, operator, value }: FilterCondition) {
  if (!value) return true;
  const actual = column === "status" ? normalizeLeadStatus(lead.status) : lead[column];
  if (actual === undefined || actual === null) return false;
  const text = actual.toLowerCase();
  const wanted = value.toLowerCase();
  switch (operator) {
    case "equals": return text === wanted;
    case "contains": return text.includes(wanted);
    case "greater_than": return Number(actual) > Number(value);
    case "less_than": return Number(actual) < Number(value);
  }
}

function CallEntry({ entry }: { entry?: CallLog }) {
  if (!entry) return <span className="muted">No calls yet</span>;
  return (
    <span className="call-entry">
      <time dateTime={entry.called_at}>{formatDateTime(entry.called_at)}</time>
      <span>{entry.notes?.trim() || "No notes"}</span>
    </span>
  );
}

interface LeadRowProps {
  lead: Lead;
  latest?: CallLog;
  previous?: CallLog;
  canManage: boolean;
  onCall: (lead: Lead) => void;
}

const LeadRow = memo(function LeadRow({ lead, latest, previous, canManage, onCall }: LeadRowProps) {
  const [open, setOpen] = useState(false);
  return (
    <tr data-open={open} data-ui="L6">
      <td className="cell-name">{lead.name}</td>
      <td className="cell-mobile phone">{formatPhone(lead.mobile) || "No number"}</td>
      <td className="cell-status"><StatusPill status={lead.status} /></td>
      <td className="cell-latest"><CallEntry entry={latest} /></td>
      <td className="cell-detail" data-label="Previous call"><CallEntry entry={previous} /></td>
      <td className="cell-detail" data-label="Agent code">{lead.agent_code || "–"}</td>
      {canManage && <td className="cell-detail" data-label="Submanager">{lead.submanager_name || "–"}</td>}
      <td className="cell-detail" data-label="Leader code">{lead.leader_code || "–"}</td>
      <td className="cell-detail" data-label="Data 1">{lead.data1 || "–"}</td>
      <td className="cell-detail" data-label="Data 2">{lead.data2 || "–"}</td>
      <td className="cell-detail" data-label="Data 3">{lead.data3 || "–"}</td>
      <td className="cell-detail" data-label="Data 4">{lead.data4 || "–"}</td>
      <td className="cell-call">
        <button type="button" className="call-button" data-ui="L7" onClick={() => onCall(lead)} disabled={!lead.mobile?.trim()} aria-label={`Call ${lead.name}`}>
          <Phone size={20} aria-hidden="true" /><span>Call</span>
        </button>
      </td>
      <td className="cell-more">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} details for ${lead.name}`}>
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      </td>
    </tr>
  );
});

interface LeadsTableProps {
  leads: Lead[];
  logs: CallLog[];
  onRefresh: () => void;
  onCall: (lead: Lead) => void;
  onNotice: (message: string) => void;
  canManage: boolean;
  submanagers: Person[];
  fileId: string | null;
  onFileUploaded: (file: MasterFile) => void;
}

export default function LeadsTable({ leads, logs, onRefresh, onCall, onNotice, canManage, submanagers, fileId, onFileUploaded }: LeadsTableProps) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusOption>("All");
  const [filters, setFilters] = useState<FilterCondition[]>([]);
  const [draftFilters, setDraftFilters] = useState<FilterCondition[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const query = useDeferredValue(search.trim().toLowerCase());

  const addFilter = () => setDraftFilters([...draftFilters, { id: Math.random().toString(), column: "name", operator: "contains", value: "" }]);
  const updateFilter = (id: string, change: Partial<FilterCondition>) =>
    setDraftFilters(draftFilters.map(filter => (filter.id === id ? { ...filter, ...change } : filter)));
  const changeColumn = (filter: FilterCondition, column: FilterColumn) => {
    if (column === "status") updateFilter(filter.id, { column, operator: "equals", value: DEFAULT_STATUS });
    else updateFilter(filter.id, { column, value: filter.column === "status" ? "" : filter.value });
  };
  const applyFilters = () => { setFilters(draftFilters); setShowFilters(false); };
  const clearFilters = () => { setDraftFilters([]); setFilters([]); setShowFilters(false); };

  // Counts follow the search and filters, so each status button shows what tapping it will list.
  const { matched, counts } = useMemo(() => {
    const matched = leads.filter(lead =>
      (!query || [lead.name, lead.agent_code, lead.leader_code, lead.mobile].some(value => value?.toLowerCase().includes(query))) &&
      filters.every(filter => matchesFilter(lead, filter)));
    const counts: Record<StatusOption, number> = { All: matched.length, Positive: 0, Negative: 0, "Not Picked": 0 };
    for (const lead of matched) counts[normalizeLeadStatus(lead.status)]++;
    return { matched, counts };
  }, [leads, query, filters]);

  const visible = useMemo(
    () => (status === "All" ? matched : matched.filter(lead => normalizeLeadStatus(lead.status) === status)),
    [matched, status],
  );
  const { shown, hasMore, sentinel } = useIncremental(visible, JSON.stringify([query, status, filters, fileId]));

  const callsByLead = useMemo(() => {
    const calls = new Map<number, CallLog[]>();
    for (const log of logs) {
      if (log.disposition === PENDING) continue;
      const entries = calls.get(log.lead_id);
      if (!entries) calls.set(log.lead_id, [log]);
      else if (entries.length < 2) entries.push(log);
    }
    return calls;
  }, [logs]);

  const handleLeadAdded = () => {
    setShowForm(false);
    setSearch("");
    setStatus("All");
    clearFilters();
    onNotice("Lead added.");
    onRefresh();
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const [XLSX, bytes, { data: userData }] = await Promise.all([import("xlsx"), file.arrayBuffer(), supabase.auth.getUser()]);
      if (!userData.user) throw new Error("Sign in again before uploading.");
      const userId = userData.user.id;
      const workbook = XLSX.read(bytes, { type: "array" });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]]);
      if (!rows.length) throw new Error("The first sheet has no lead rows.");

      const normalizeHeader = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");
      const cells = rows.map(row => new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), String(value ?? "").trim()])));
      const requiredHeaders = ["agentCode", "name", "mobile", "submanagerName", "leaderCode", "data1", "data2", "data3", "data4"];
      // Blank cells are left out of a row, so a column counts as present if any row has it.
      const headers = new Set(cells.flatMap(row => [...row.keys()]));
      const headerRow = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[workbook.SheetNames[0]], { header: 1 })[0] ?? [];
      headerRow.forEach(header => headers.add(normalizeHeader(String(header ?? ""))));
      const missing = requiredHeaders.filter(header => !headers.has(normalizeHeader(header)));
      if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}.`);

      const peopleByName = new Map(submanagers.map(person => [person.name.trim().toLowerCase(), person.id]));
      const newLeads = cells.map(row => {
        const value = (header: string) => row.get(normalizeHeader(header)) ?? "";
        const submanager = value("submanagerName");
        return {
          agent_code: value("agentCode"),
          name: value("name"),
          mobile: value("mobile"),
          submanager_name: submanager,
          leader_code: value("leaderCode"),
          data1: value("data1"),
          data2: value("data2"),
          data3: value("data3"),
          data4: value("data4"),
          status: DEFAULT_STATUS,
          source: "Excel",
          user_id: userId,
          manager_id: userId,
          submanager_id: peopleByName.get(submanager.toLowerCase()) ?? null,
        };
      });

      const { data: masterFileData, error: fileError } = await supabase.from("master_files")
        .insert({ manager_id: userId, file_name: file.name, row_count: newLeads.length } as never)
        .select()
        .single();
      if (fileError) throw fileError;
      const masterFile = masterFileData as unknown as MasterFile;

      const { error } = await supabase.from("leads").insert(newLeads.map(lead => ({ ...lead, file_id: masterFile.id })) as never);
      if (error) {
        await supabase.from("master_files").delete().eq("id", masterFile.id);
        throw error;
      }
      const unmatched = newLeads.filter(lead => lead.submanager_name && !lead.submanager_id).length;
      onNotice(unmatched
        ? `${formatCount(newLeads.length)} leads uploaded. ${formatCount(unmatched)} have a submanagerName that matches no one in People.`
        : `${formatCount(newLeads.length)} leads uploaded.`);
      onFileUploaded(masterFile);
    } catch (error) {
      onNotice(`Upload failed. ${errorMessage(error, "Check the file's columns and try again.")}`);
    } finally {
      setUploading(false);
      input.value = "";
    }
  };

  return (
    <>
      <div className="lead-tools">
        <div className="search-row">
          <label className="search" data-ui="L1">
            <Search size={20} aria-hidden="true" />
            <span className="sr-only">Search leads</span>
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, mobile or code" />
          </label>
          <button
            type="button"
            className="button"
            data-ui="L2"
            aria-expanded={showFilters}
            onClick={() => { if (!showFilters) setDraftFilters(filters); setShowFilters(!showFilters); }}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
            {filters.length ? `Filters (${filters.length})` : "Filters"}
          </button>
        </div>

        <div className="status-filter" role="group" aria-label="Filter by call status" data-ui="L3">
          {STATUS_OPTIONS.map(option => (
            <button
              key={option}
              type="button"
              data-tone={option === "All" ? "all" : STATUS_TONE[option]}
              aria-pressed={status === option}
              onClick={() => setStatus(option)}
            >
              <strong>{formatCount(counts[option])}</strong>
              <span>{option}</span>
            </button>
          ))}
        </div>
      </div>

      {showFilters && (
        <section className="filter-panel" aria-label="More filters" data-ui="L9">
          {draftFilters.length === 0 && <p className="muted">Add a condition to narrow the list, such as Data 1 equals A.</p>}
          {draftFilters.map(filter => (
            <div key={filter.id} className="filter-row">
              <select aria-label="Column" value={filter.column} onChange={event => changeColumn(filter, event.target.value as FilterColumn)}>
                {FILTER_COLUMNS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {filter.column === "status" ? (
                <select aria-label="Status" className="filter-value" value={filter.value} onChange={event => updateFilter(filter.id, { value: event.target.value })}>
                  {LEAD_STATUSES.map(option => <option key={option}>{option}</option>)}
                </select>
              ) : (
                <>
                  <select aria-label="Condition" value={filter.operator} onChange={event => updateFilter(filter.id, { operator: event.target.value as Operator })}>
                    {OPERATORS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <input aria-label="Value" className="filter-value" value={filter.value} onChange={event => updateFilter(filter.id, { value: event.target.value })} placeholder="Value" />
                </>
              )}
              <button type="button" className="icon-button" aria-label="Remove condition" onClick={() => setDraftFilters(draftFilters.filter(other => other.id !== filter.id))}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
          ))}
          <div className="filter-actions">
            <button type="button" className="button" onClick={addFilter}><Plus size={18} aria-hidden="true" /> Add condition</button>
            <button type="button" className="button" onClick={clearFilters}>Clear</button>
            <button type="button" className="button primary" onClick={applyFilters}>Apply filters</button>
          </div>
        </section>
      )}

      {canManage && (
        <div className="manage-row">
          <button type="button" className="button" data-ui="L4" onClick={() => setShowForm(true)}><Plus size={18} aria-hidden="true" /> Add lead</button>
          <button type="button" className="button" data-ui="L5" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <Upload size={18} aria-hidden="true" /> {uploading ? "Uploading" : "Upload Excel"}
          </button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={handleFileUpload} aria-label="Upload Excel file" />
          <ExcelInfo />
        </div>
      )}

      {visible.length === 0 ? (
        <p className="empty">{leads.length ? "No leads match. Clear the search or pick another status." : canManage ? "No leads yet. Upload an Excel file or add a lead." : "No leads are assigned to you in this file."}</p>
      ) : (
        <div className="table-wrap">
          <table className="lead-table">
            <thead>
              <tr>
                {["Name", "Mobile", "Status", "Latest call", "Previous call", "Agent code", ...(canManage ? ["Submanager"] : []), "Leader code", "Data 1", "Data 2", "Data 3", "Data 4"].map(heading => <th key={heading} scope="col">{heading}</th>)}
                <th scope="col" className="cell-call"><span className="sr-only">Call</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map(lead => {
                const calls = callsByLead.get(lead.id);
                return <LeadRow key={lead.id} lead={lead} latest={calls?.[0]} previous={calls?.[1]} canManage={canManage} onCall={onCall} />;
              })}
            </tbody>
          </table>
          {hasMore && <div ref={sentinel} className="more-rows">Loading more leads</div>}
        </div>
      )}

      {showForm && <AddLeadForm fileId={fileId} onClose={() => setShowForm(false)} onAdded={handleLeadAdded} />}
    </>
  );
}
