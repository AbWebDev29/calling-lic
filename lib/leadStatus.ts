export const LEAD_STATUSES = ["Positive", "Negative", "Not Picked"] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const DEFAULT_STATUS: LeadStatus = "Not Picked";

// A call log carries this until the caller picks an outcome. It is never offered as a choice.
export const PENDING = "Pending";

// Keep in step with supabase-status-migration.sql.
const LEGACY_STATUS_MAP: Record<string, LeadStatus> = {
  positive: "Positive",
  interested: "Positive",
  "follow up": "Positive",
  contacted: "Positive",
  negative: "Negative",
  "not interested": "Negative",
  "do not call": "Negative",
  "wrong number": "Negative",
};

export function normalizeLeadStatus(status: string | null | undefined): LeadStatus {
  return LEGACY_STATUS_MAP[(status ?? "").trim().toLowerCase()] ?? DEFAULT_STATUS;
}

export const STATUS_TONE: Record<LeadStatus, "positive" | "negative" | "missed"> = {
  Positive: "positive",
  Negative: "negative",
  "Not Picked": "missed",
};
