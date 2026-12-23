"use client";

import { useMemo } from "react";
import { LEAD_STATUSES, normalizeLeadStatus, PENDING, STATUS_TONE, type LeadStatus } from "@/lib/leadStatus";
import { formatCount, formatDateTime } from "@/lib/format";
import type { CallLog, Lead } from "@/lib/types";
import StatusPill from "./StatusPill";

interface AnalyticsProps {
  logs: CallLog[];
  leads: Lead[];
  leadsById: Map<number, Lead>;
  showSubmanager: boolean;
}

const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short" });

function summarize(logs: CallLog[], leads: Lead[]) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - i));
    return { key: date.toDateString(), label: weekday.format(date), calls: 0 };
  });
  const dayIndex = new Map(days.map(day => [day.key, day]));
  const results: Record<LeadStatus, number> = { Positive: 0, Negative: 0, "Not Picked": 0 };
  const byLead = new Map<number, { last: CallLog; count: number }>();
  let total = 0;

  // Logs arrive newest first, so the first one seen for a lead is its latest call.
  for (const log of logs) {
    if (log.disposition === PENDING) continue;
    total++;
    results[normalizeLeadStatus(log.disposition)]++;
    const day = dayIndex.get(new Date(log.called_at).toDateString());
    if (day) day.calls++;
    const entry = byLead.get(log.lead_id);
    if (entry) entry.count++;
    else byLead.set(log.lead_id, { last: log, count: 1 });
  }

  const positive = leads.filter(lead => normalizeLeadStatus(lead.status) === "Positive").length;
  return {
    days,
    results,
    total,
    today: days[6].calls,
    positive,
    conversion: leads.length ? Math.round((positive / leads.length) * 100) : 0,
    mostCalled: [...byLead.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  };
}

export default function Analytics({ logs, leads, leadsById, showSubmanager }: AnalyticsProps) {
  const { days, results, total, today, positive, conversion, mostCalled } = useMemo(() => summarize(logs, leads), [logs, leads]);
  const busiest = Math.max(1, ...days.map(day => day.calls));

  return (
    <div className="analytics">
      <dl className="stats" data-ui="A1">
        <div><dt>Calls today</dt><dd>{formatCount(today)}</dd></div>
        <div><dt>All calls</dt><dd>{formatCount(total)}</dd></div>
        <div><dt>Positive leads</dt><dd>{formatCount(positive)}</dd></div>
        <div><dt>Conversion</dt><dd>{conversion}%</dd></div>
      </dl>

      <section data-ui="A2">
        <h2>Calls in the last 7 days</h2>
        <ol className="day-chart">
          {days.map(day => (
            <li key={day.key}>
              <span>{day.calls}</span>
              <i style={{ height: `${(day.calls / busiest) * 100}%` }} />
              <span>{day.label}</span>
            </li>
          ))}
        </ol>
      </section>

      <section data-ui="A3">
        <h2>Call results</h2>
        <dl className="result-bars">
          {LEAD_STATUSES.map(status => (
            <div key={status} data-tone={STATUS_TONE[status]}>
              <dt>{status}</dt>
              <dd>{formatCount(results[status])}</dd>
              <i style={{ width: `${total ? (results[status] / total) * 100 : 0}%` }} />
            </div>
          ))}
        </dl>
      </section>

      <section className="most-called" data-ui="A4">
        <h2>Most called leads</h2>
        {mostCalled.length === 0 && <p className="muted">Call a lead to see it here.</p>}
        <ol>
          {mostCalled.map(({ last, count }) => (
            <li key={last.lead_id}>
              <div>
                <strong>{last.lead_name}</strong>
                <span>Last call {formatDateTime(last.called_at)}</span>
                {showSubmanager && leadsById.get(last.lead_id)?.submanager_name && <span>{leadsById.get(last.lead_id)?.submanager_name}</span>}
              </div>
              <StatusPill status={last.disposition} />
              <b>{count} {count === 1 ? "call" : "calls"}</b>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
