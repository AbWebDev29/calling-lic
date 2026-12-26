"use client";

import { useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, PieChart, Pie, Cell, Legend
} from "recharts";
import SafeDate from "./SafeDate";
import { latestNopByLead, summarizeNop } from "@/lib/nop";
import { normalizeLeadStatus } from "@/lib/leadStatus";

interface Lead {
  id: number;
  status: string;
  submanager_name?: string;
  leader_code?: string;
}

interface CallLog {
  id: number;
  lead_id: number;
  lead_name: string;
  company: string;
  disposition: string;
  notes?: string;
  nop?: number | null;
  called_at: string;
  user_id?: string;
}

interface AnalyticsProps {
  logs: CallLog[];
  leads: Lead[];
  fileLabel: string;
  callerName: (userId?: string) => string;
  onExport: () => void;
  showSubmanager?: boolean;
}

const DISP_COLORS: Record<string, string> = {
  "Positive": "#10b981",
  "Negative": "#ef4444",
  "Not Picked": "#0ea5e9",
};

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 text-slate-100 px-3.5 py-2 rounded-lg text-xs">
      <div className="font-bold mb-0.5">{label}</div>
      <div>{payload[0].value} call{payload[0].value !== 1 ? "s" : ""}</div>
    </div>
  );
}

function StatCard({ icon, label, value, accent }: { icon: string; label: string; value: string | number; accent: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-3.5 p-4.5 flex items-center gap-4" style={{ borderLeft: `4px solid ${accent}` } as React.CSSProperties}>
      <div className="text-2xl leading-none">{icon}</div>
      <div>
        <div className="text-xs text-slate-600 font-medium mb-0.75">{label}</div>
        <div className="text-2xl font-black text-slate-900 leading-none">{value}</div>
      </div>
    </div>
  );
}

export default function Analytics({ logs, leads, fileLabel, callerName, onExport, showSubmanager = false }: AnalyticsProps) {
  const activeLogs = useMemo(() => logs.filter(l => l.disposition !== "Pending"), [logs]);
  const submanagerByLead = useMemo(() => new Map(leads.map(lead => [lead.id, lead.submanager_name])), [leads]);

  const nopByLead = useMemo(() => latestNopByLead(activeLogs), [activeLogs]);
  const summary = summarizeNop(activeLogs, leads, callerName);
  const [creatingPdf, setCreatingPdf] = useState(false);

  const downloadPdf = async () => {
    setCreatingPdf(true);
    try {
      const { downloadSummaryPdf } = await import("@/lib/summaryPdf");
      downloadSummaryPdf(summary, fileLabel);
    } catch (error) {
      console.error("Error creating PDF:", error);
      alert("Could not create the PDF. Check your connection and try again.");
    } finally {
      setCreatingPdf(false);
    }
  };

  const weekData = useMemo(() => {
    const callsByDay = new Map<string, number>();
    activeLogs.forEach(l => {
      const day = new Date(l.called_at).toDateString();
      callsByDay.set(day, (callsByDay.get(day) || 0) + 1);
    });
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      return {
        day: d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" }),
        calls: callsByDay.get(d.toDateString()) || 0
      };
    });
  }, [activeLogs]);

  const dispData = useMemo(() => {
    const counts: Record<string, number> = {};
    activeLogs.forEach(l => {
      const disposition = normalizeLeadStatus(l.disposition);
      counts[disposition] = (counts[disposition] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({
      name,
      value,
      fill: DISP_COLORS[name] || "#94a3b8"
    }));
  }, [activeLogs]);

  const totalCalls = activeLogs.length;
  const hotLeads = leads.filter(l => normalizeLeadStatus(l.status) === "Positive").length;
  const callsToday = activeLogs.filter(
    l => new Date(l.called_at).toDateString() === new Date().toDateString()
  ).length;
  const convRate = leads.length ? Math.round((hotLeads / leads.length) * 100) : 0;

  const topPerformers = Object.values(
    activeLogs.reduce((acc: Record<number, { leadId: number; leadName: string; company: string; submanagerName: string; count: number; lastDisp: string; lastTs: string }>, l) => {
      if (!acc[l.lead_id]) {
        acc[l.lead_id] = {
          leadId: l.lead_id,
          leadName: l.lead_name,
          company: l.company,
          submanagerName: submanagerByLead.get(l.lead_id) || "—",
          count: 0,
          lastDisp: normalizeLeadStatus(l.disposition),
          lastTs: l.called_at
        };
      }
      acc[l.lead_id].count++;
      if (l.called_at > acc[l.lead_id].lastTs) {
        acc[l.lead_id].lastTs = l.called_at;
        acc[l.lead_id].lastDisp = normalizeLeadStatus(l.disposition);
      }
      return acc;
    }, {})
  ).sort((a, b) => b.count - a.count).slice(0, 5);

  return (
    <div>
      {/* Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-7">
        <StatCard icon="📞" label="Total Calls Logged" value={totalCalls} accent="#6366f1" />
        <StatCard icon="🔥" label="Positive Leads" value={hotLeads} accent="#10b981" />
        <StatCard icon="📅" label="Calls Today" value={callsToday} accent="#f59e0b" />
        <StatCard icon="📈" label="Conversion Rate" value={`${convRate}%`} accent="#ec4899" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        {/* Bar chart: calls per day */}
        <div className="bg-white border border-slate-200 rounded-3.5 p-5.5">
          <div className="flex justify-between items-center mb-4.5">
            <div>
              <div className="font-black text-base text-slate-900">Calls — Last 7 Days</div>
              <div className="text-xs text-slate-400 mt-0.5">Daily call volume</div>
            </div>
            <button
              onClick={onExport}
              className="px-3.5 py-1.75 bg-slate-900 text-white border-none rounded-lg text-xs font-bold cursor-pointer hover:bg-slate-800 transition-colors"
            >
              ⬇️ Export
            </button>
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={weekData} barSize={28}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f8fafc" }} />
              <Bar dataKey="calls" fill="#6366f1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Pie chart: disposition breakdown */}
        <div className="bg-white border border-slate-200 rounded-3.5 p-5.5">
          <div className="font-black text-base text-slate-900 mb-1">Disposition Breakdown</div>
          <div className="text-xs text-slate-400 mb-3.5">All logged calls</div>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie
                data={dispData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={80}
                paddingAngle={3}
              >
                {dispData.map((entry, i) => (
                  <Cell key={`cell-${i}`} fill={entry.fill} />
                ))}
              </Pie>
              <Tooltip formatter={(v, n) => [`${v} calls`, n]} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* NOP by leader code */}
      <div className="bg-white border border-slate-200 rounded-3.5 p-5.5 mb-5">
        <div className="flex justify-between items-center mb-4">
          <div>
            <div className="font-black text-base text-slate-900">NOP by Leader Code</div>
            <div className="text-xs text-slate-400 mt-0.5">Latest NOP of each agent called</div>
          </div>
          <button
            onClick={downloadPdf}
            disabled={creatingPdf || activeLogs.length === 0}
            className="px-3.5 py-1.75 bg-slate-900 text-white border-none rounded-lg text-xs font-bold cursor-pointer hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            {creatingPdf ? "Creating..." : "⬇️ Summary PDF"}
          </button>
        </div>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100">
              {["Leader Code", "Agents Called", "NOP"].map(h => (
                <th key={h} className="px-3 py-2 text-left font-black text-slate-400 text-2xs uppercase tracking-tighter">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.byLeader.map(row => (
              <tr key={row.leaderCode} className="border-b border-slate-50">
                <td className="px-3 py-2.5 font-bold text-slate-900">{row.leaderCode}</td>
                <td className="px-3 py-2.5 text-slate-600">{row.agents}</td>
                <td className="px-3 py-2.5 font-black text-indigo-600">{row.nop}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="px-3 py-2.5 font-black text-slate-900">Total</td>
              <td className="px-3 py-2.5 font-black text-slate-900">{summary.agents}</td>
              <td className="px-3 py-2.5 font-black text-indigo-600">{summary.nop}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Top Performers Table */}
      <div className="bg-white border border-slate-200 rounded-3.5 p-5.5">
        <div className="font-black text-base text-slate-900 mb-4">Top Performing Leads</div>
        <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100">
              {(showSubmanager ? ["Lead", "Submanager", "Company", "Total Calls", "NOP", "Last Disposition", "Last Call"] : ["Lead", "Company", "Total Calls", "NOP", "Last Disposition", "Last Call"]).map(h => (
                <th
                  key={h}
                  className="px-3 py-2 text-left font-black text-slate-400 text-2xs uppercase tracking-tighter"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {topPerformers.map((row, i) => (
              <tr key={row.leadId} className={`${i < 4 ? "border-b border-slate-50" : ""}`}>
                <td className="px-3 py-2.5 font-bold text-slate-900">{row.leadName}</td>
                {showSubmanager && <td className="px-3 py-2.5 text-slate-600">{row.submanagerName}</td>}
                <td className="px-3 py-2.5 text-slate-600">{row.company}</td>
                <td className="px-3 py-2.5 font-black text-indigo-600">{row.count}</td>
                <td className="px-3 py-2.5 font-black text-indigo-600">{nopByLead.get(row.leadId)?.nop ?? "—"}</td>
                <td className="px-3 py-2.5">
                  <span className="inline-block px-2 py-0.75 bg-emerald-50 text-emerald-700 border border-emerald-200 text-2xs font-bold rounded-full">
                    {row.lastDisp}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-slate-400 text-2xs">
                  <SafeDate date={row.lastTs} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
