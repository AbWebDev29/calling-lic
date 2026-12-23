"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { DEFAULT_STATUS, LEAD_STATUSES } from "@/lib/leadStatus";
import { errorMessage } from "@/lib/workspace";

const EMPTY_LEAD = { name: "", mobile: "", agent_code: "", leader_code: "", data1: "", data2: "", data3: "", data4: "", status: DEFAULT_STATUS as string };
type Field = keyof typeof EMPTY_LEAD;

const DATA_FIELDS: [Field, string][] = [["data1", "Data 1"], ["data2", "Data 2"], ["data3", "Data 3"], ["data4", "Data 4"]];

interface AddLeadFormProps {
  fileId: string | null;
  onClose: () => void;
  onAdded: () => void;
}

export default function AddLeadForm({ fileId, onClose, onAdded }: AddLeadFormProps) {
  const [lead, setLead] = useState(EMPTY_LEAD);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => { dialog.current?.showModal(); }, []);

  const bind = (field: Field) => ({
    value: lead[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { value } = event.target;
      setLead(current => ({ ...current, [field]: value }));
      setError("");
    },
  });

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { data: userData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const optional = (field: Field) => lead[field].trim() || null;
      const { error: insertError } = await supabase.from("leads").insert({
        user_id: userData.user.id,
        manager_id: userData.user.id,
        file_id: fileId,
        name: lead.name.trim(),
        agent_code: optional("agent_code"),
        mobile: optional("mobile"),
        leader_code: optional("leader_code"),
        data1: optional("data1"),
        data2: optional("data2"),
        data3: optional("data3"),
        data4: optional("data4"),
        status: lead.status,
        source: "Manual",
      } as never);
      if (insertError) throw insertError;
      onAdded();
    } catch (failure) {
      setError(errorMessage(failure, "The lead was not saved. Try again."));
      setSaving(false);
    }
  };

  return (
    <dialog ref={dialog} className="sheet" aria-labelledby="add-lead-title" onClose={onClose}>
      <header className="sheet-head"><h2 id="add-lead-title">Add lead</h2></header>
      <form onSubmit={save} data-ui="F1">
        <div className="form-grid">
          <label className="field wide"><span>Full name</span><input required maxLength={120} autoComplete="off" {...bind("name")} /></label>
          <label className="field wide"><span>Mobile</span><input type="tel" maxLength={30} autoComplete="off" {...bind("mobile")} /></label>
          <label className="field wide">
            <span>Status</span>
            <select {...bind("status")}>{LEAD_STATUSES.map(status => <option key={status}>{status}</option>)}</select>
          </label>
          <label className="field"><span>Agent code</span><input maxLength={80} {...bind("agent_code")} /></label>
          <label className="field"><span>Leader code</span><input maxLength={80} {...bind("leader_code")} /></label>
          {DATA_FIELDS.map(([field, label]) => (
            <label className="field" key={field}><span>{label}</span><input maxLength={120} {...bind(field)} /></label>
          ))}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="sheet-actions">
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={saving}>{saving ? "Saving" : "Add lead"}</button>
        </div>
      </form>
    </dialog>
  );
}
