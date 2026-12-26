export interface NopLog {
  lead_id: number;
  disposition: string;
  user_id?: string;
  nop?: number | null;
}

interface NopLead {
  id: number;
  leader_code?: string;
}

export interface LeaderNop {
  leaderCode: string;
  agents: number;
  nop: number;
}

export interface CallerNop extends LeaderNop {
  caller: string;
}

export interface NopSummary {
  byLeader: LeaderNop[];
  byCaller: CallerNop[];
  agents: number;
  nop: number;
}

export const NO_LEADER_CODE = "No leader code";

/**
 * Each lead's latest call that has a NOP. `logs` must be newest first.
 * A repeat call replaces the earlier number, so totals never count one agent twice.
 */
export function latestNopByLead<T extends NopLog>(logs: T[]): Map<number, T & { nop: number }> {
  const latest = new Map<number, T & { nop: number }>();
  for (const log of logs) {
    if (log.disposition === "Pending" || log.nop == null || latest.has(log.lead_id)) continue;
    latest.set(log.lead_id, log as T & { nop: number });
  }
  return latest;
}

/** Agents called and NOP per leader code, in total and per caller. A NOP belongs to whoever recorded it. */
export function summarizeNop(logs: NopLog[], leads: NopLead[], callerName: (userId?: string) => string): NopSummary {
  const leaderByLead = new Map(leads.map(lead => [lead.id, lead.leader_code?.trim() || NO_LEADER_CODE]));
  const leaders = new Map<string, { agents: Set<number>; nop: number }>();
  const callers = new Map<string, { userId?: string; leaderCode: string; agents: Set<number>; nop: number }>();
  const agents = new Set<number>();
  let nop = 0;

  const groupsFor = (log: NopLog) => {
    const leaderCode = leaderByLead.get(log.lead_id) ?? NO_LEADER_CODE;
    const callerKey = JSON.stringify([log.user_id, leaderCode]);
    let leader = leaders.get(leaderCode);
    if (!leader) leaders.set(leaderCode, leader = { agents: new Set(), nop: 0 });
    let caller = callers.get(callerKey);
    if (!caller) callers.set(callerKey, caller = { userId: log.user_id, leaderCode, agents: new Set(), nop: 0 });
    return [leader, caller];
  };

  for (const log of logs) {
    if (log.disposition === "Pending") continue;
    agents.add(log.lead_id);
    for (const group of groupsFor(log)) group.agents.add(log.lead_id);
  }
  for (const log of latestNopByLead(logs).values()) {
    nop += log.nop;
    for (const group of groupsFor(log)) group.nop += log.nop;
  }

  const byCode = (a: LeaderNop, b: LeaderNop) =>
    Number(a.leaderCode === NO_LEADER_CODE) - Number(b.leaderCode === NO_LEADER_CODE)
    || a.leaderCode.localeCompare(b.leaderCode, "en", { numeric: true });
  return {
    byLeader: [...leaders].map(([leaderCode, group]) => ({ leaderCode, agents: group.agents.size, nop: group.nop })).sort(byCode),
    byCaller: [...callers.values()]
      .map(group => ({ caller: callerName(group.userId), leaderCode: group.leaderCode, agents: group.agents.size, nop: group.nop }))
      .sort((a, b) => a.caller.localeCompare(b.caller, "en") || byCode(a, b)),
    agents: agents.size,
    nop,
  };
}
