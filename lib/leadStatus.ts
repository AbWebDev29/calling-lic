export const LEAD_STATUSES = ["Positive", "Negative", "Not Picked"] as const;

// Keep in step with supabase-status-migration.sql.
const STATUS_MAP: Record<string, string> = {
  positive: "Positive",
  interested: "Positive",
  "follow up": "Positive",
  contacted: "Positive",
  negative: "Negative",
  "not interested": "Negative",
  "do not call": "Negative",
  "wrong number": "Negative",
};

export function normalizeLeadStatus(status: string | null | undefined): string {
  return STATUS_MAP[(status ?? "").trim().toLowerCase()] ?? "Not Picked";
}
