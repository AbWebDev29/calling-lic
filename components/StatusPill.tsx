import { normalizeLeadStatus, STATUS_TONE } from "@/lib/leadStatus";

export default function StatusPill({ status }: { status: string | null | undefined }) {
  const label = normalizeLeadStatus(status);
  return <span className="pill" data-tone={STATUS_TONE[label]}>{label}</span>;
}
