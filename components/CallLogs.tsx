"use client";

import { Download } from "lucide-react";
import { formatCount, formatDateTime, formatPhone } from "@/lib/format";
import { useIncremental } from "@/lib/useIncremental";
import type { CallLog, Lead } from "@/lib/types";
import StatusPill from "./StatusPill";

export type CallPeriod = "day" | "week" | "all";

const PERIODS: [CallPeriod, string][] = [["day", "Today"], ["week", "This week"], ["all", "All dates"]];

interface CallLogsProps {
  logs: CallLog[];
  leadsById: Map<number, Lead>;
  period: CallPeriod;
  onPeriodChange: (period: CallPeriod) => void;
  onExport: () => void;
  showSubmanager: boolean;
  fileId: string | null;
}

export default function CallLogs({ logs, leadsById, period, onPeriodChange, onExport, showSubmanager, fileId }: CallLogsProps) {
  const { shown, hasMore, sentinel } = useIncremental(logs, `${fileId}-${period}`);

  return (
    <>
      <div className="log-tools">
        <div className="segmented" role="group" aria-label="Call dates" data-ui="C1">
          {PERIODS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={period === id} onClick={() => onPeriodChange(id)}>{label}</button>
          ))}
        </div>
        <button type="button" className="button" data-ui="C2" onClick={onExport} disabled={!logs.length}><Download size={18} aria-hidden="true" /> Export CSV</button>
      </div>
      <p className="muted result-count">{formatCount(logs.length)} {logs.length === 1 ? "call" : "calls"}</p>

      {logs.length === 0 ? (
        <p className="empty">No calls in this period. Calls you make from Leads show up here.</p>
      ) : (
        <div className="table-wrap">
          <table className="log-table">
            <thead>
              <tr>
                {["Lead", "Mobile", "Result", "Notes", ...(showSubmanager ? ["Submanager"] : []), "Date"].map(heading => <th key={heading} scope="col">{heading}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map(log => (
                <tr key={log.id} data-ui="C3">
                  <td className="cell-name">{log.lead_name}</td>
                  <td className="cell-mobile phone">{formatPhone(log.phone)}</td>
                  <td className="cell-status"><StatusPill status={log.disposition} /></td>
                  <td className="cell-notes">{log.notes?.trim()}</td>
                  {showSubmanager && <td className="cell-owner">{leadsById.get(log.lead_id)?.submanager_name}</td>}
                  <td className="cell-date"><time dateTime={log.called_at}>{formatDateTime(log.called_at)}</time></td>
                </tr>
              ))}
            </tbody>
          </table>
          {hasMore && <div ref={sentinel} className="more-rows">Loading more calls</div>}
        </div>
      )}
    </>
  );
}
