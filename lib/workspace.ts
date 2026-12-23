import { supabase } from "@/lib/supabaseClient";
import type { CallLog, Lead, MasterFile, Person, Role } from "@/lib/types";

const PAGE_SIZE = 1000;
const PARALLEL_PAGES = 4;

const LEAD_COLUMNS =
  "id, agent_code, name, mobile, submanager_name, submanager_id, manager_id, file_id, leader_code, data1, data2, data3, data4, status, source";
const LOG_COLUMNS =
  "id, lead_id, lead_name, company, phone, disposition, notes, called_at, manager_id, user_id, file_id";

export interface Scope {
  userId: string;
  role: Role;
  managerId: string;
  fileId: string | null;
}

async function fetchAllPages<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const load = async (page: number) => {
    const { data, error } = await fetchPage(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) throw error;
    return (data as T[] | null) ?? [];
  };

  const rows = await load(0);
  if (rows.length < PAGE_SIZE) return rows;
  for (let next = 1; ; next += PARALLEL_PAGES) {
    const pages = await Promise.all(Array.from({ length: PARALLEL_PAGES }, (_, i) => load(next + i)));
    for (const page of pages) rows.push(...page);
    if (pages.some(page => page.length < PAGE_SIZE)) return rows;
  }
}

// Rows of one upload share created_at, so paging needs id as a tiebreaker to avoid gaps and repeats.
export function fetchLeads({ managerId, fileId }: Scope) {
  return fetchAllPages<Lead>((from, to) => {
    // RLS narrows this to the assigned rows for a submanager.
    const query = supabase.from("leads").select(LEAD_COLUMNS).eq("manager_id", managerId);
    return (fileId ? query.eq("file_id", fileId) : query)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
  });
}

export function fetchCallLogs({ userId, role, fileId }: Scope) {
  return fetchAllPages<CallLog>((from, to) => {
    const query = supabase.from("call_logs").select(LOG_COLUMNS).eq(role === "manager" ? "manager_id" : "user_id", userId);
    return (fileId ? query.eq("file_id", fileId) : query)
      .order("called_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
  });
}

export async function fetchMasterFiles(): Promise<MasterFile[]> {
  const { data, error } = await supabase
    .from("master_files")
    .select("id, manager_id, file_name, row_count, uploaded_at")
    .order("uploaded_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as MasterFile[];
}

export async function fetchProfile(userId: string): Promise<{ role: Role; managerId: string }> {
  const { data, error } = await supabase.from("profiles").select("role, manager_id").eq("id", userId).single();
  if (error) throw error;
  const profile = data as unknown as { role: Role; manager_id: string | null };
  return { role: profile.role, managerId: profile.role === "manager" ? userId : profile.manager_id ?? "" };
}

export async function fetchSubmanagers(managerId: string): Promise<Person[]> {
  const { data } = await supabase.from("profiles").select("id, name, email").eq("manager_id", managerId).eq("role", "submanager");
  return (data ?? []) as Person[];
}

export const errorMessage = (error: unknown, fallback: string) =>
  (error as { message?: string } | null)?.message || fallback;
