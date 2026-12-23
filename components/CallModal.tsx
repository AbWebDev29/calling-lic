"use client";

import { useEffect, useRef, useState } from "react";
import { PhoneMissed, ThumbsDown, ThumbsUp } from "lucide-react";
import { LEAD_STATUSES, STATUS_TONE, type LeadStatus } from "@/lib/leadStatus";
import { formatPhone } from "@/lib/format";
import type { Lead } from "@/lib/types";

interface CallModalProps {
  lead: Lead;
  callReturnedFromDialer: boolean;
  onClose: () => void;
  onSave: (disposition: LeadStatus, notes: string) => Promise<void>;
}

const ICONS = { Positive: ThumbsUp, Negative: ThumbsDown, "Not Picked": PhoneMissed };

export default function CallModal({ lead, callReturnedFromDialer, onClose, onSave }: CallModalProps) {
  const [disposition, setDisposition] = useState<LeadStatus | null>(null);
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => { dialog.current?.showModal(); }, []);

  const handleSave = async () => {
    if (!disposition) return;
    setIsSaving(true);
    try {
      await onSave(disposition, notes);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    // Escape and the Android back button must not dismiss this: only Discard call removes the record.
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="call-title"
      onCancel={event => event.preventDefault()}
      onClose={() => dialog.current?.showModal()}
    >
      <header className="sheet-head" data-ui="S1">
        <h2 id="call-title">{lead.name}</h2>
        <p className="phone">{formatPhone(lead.mobile)}</p>
        <p>{callReturnedFromDialer ? "Welcome back. How did the call go?" : "Your dialer is opening. Pick the result after the call."}</p>
      </header>

      <fieldset className="outcomes" data-ui="S2">
        <legend className="sr-only">Call result</legend>
        {LEAD_STATUSES.map(status => {
          const Icon = ICONS[status];
          return (
            <label key={status} data-tone={STATUS_TONE[status]}>
              <input type="radio" name="disposition" value={status} checked={disposition === status} onChange={() => setDisposition(status)} />
              <Icon size={24} aria-hidden="true" />
              {status}
            </label>
          );
        })}
      </fieldset>

      <label className="field" data-ui="S3">
        <span>Notes</span>
        <textarea value={notes} onChange={event => setNotes(event.target.value)} rows={3} placeholder="Call back Thursday after 4" />
      </label>

      <div className="sheet-actions" data-ui="S4">
        <button type="button" className="button" onClick={onClose} disabled={isSaving}>Discard call</button>
        <button type="button" className="button primary" onClick={handleSave} disabled={isSaving || !disposition}>
          {isSaving ? "Saving" : "Save call"}
        </button>
      </div>
    </dialog>
  );
}
