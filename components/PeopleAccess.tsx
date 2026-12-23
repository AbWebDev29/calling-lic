"use client";

import { useState } from "react";
import { Upload } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { errorMessage } from "@/lib/workspace";
import type { Person } from "@/lib/types";

const normalizeHeader = (header: string) => header.replace(/^\uFEFF/, "").toLowerCase().replace(/[\s_-]/g, "");

export default function PeopleAccess({ people, onCreated }: { people: Person[]; onCreated: (people: Person[]) => void }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const [XLSX, bytes] = await Promise.all([import("xlsx"), file.arrayBuffer()]);
      const workbook = XLSX.read(bytes, { type: "array" });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: "" });
      const accounts = rows.map(row => {
        const cells = new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), String(value ?? "")]));
        return {
          name: (cells.get("submanagername") ?? cells.get("name") ?? "").trim(),
          email: (cells.get("email") ?? "").trim(),
          password: cells.get("password") ?? "",
        };
      });
      const valid = accounts.filter(account => account.name && account.email && account.password);
      if (!valid.length) throw new Error(`No complete rows found. Use the columns submanagerName, email and password. This file has: ${rows[0] ? Object.keys(rows[0]).join(", ") : "an empty sheet"}.`);

      const { data: session } = await supabase.auth.getSession();
      const response = await fetch("/api/submanagers", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.session?.access_token || ""}` },
        body: JSON.stringify({ accounts: valid }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The accounts were not created.");
      onCreated(result.people);

      const skipped = accounts.length - valid.length;
      setMessage([
        `Created ${result.created} account(s).`,
        skipped && `Skipped ${skipped} incomplete row(s).`,
        result.errors?.length && `${result.errors.length} row(s) failed: ${result.errors.join("; ")}`,
      ].filter(Boolean).join(" "));
    } catch (error) {
      setMessage(errorMessage(error, "This file could not be read."));
    } finally {
      setBusy(false);
      input.value = "";
    }
  };

  return (
    <div className="people">
      <section data-ui="P1">
        <h2>Add submanagers</h2>
        <p>Upload an Excel file with the columns submanagerName, email and password. Each row becomes an account.</p>
        <label className="button primary" aria-disabled={busy}>
          <Upload size={18} aria-hidden="true" /> {busy ? "Creating accounts" : "Upload accounts"}
          <input type="file" className="sr-only" accept=".xlsx,.xls,.csv" disabled={busy} onChange={handleUpload} />
        </label>
        {message && <p role="status">{message}</p>}
      </section>
      <section data-ui="P2">
        <h2>Submanagers</h2>
        {people.length === 0 && <p className="muted">No submanagers yet.</p>}
        <ul>{people.map(person => <li key={person.id}><strong>{person.name}</strong><span>{person.email}</span></li>)}</ul>
      </section>
    </div>
  );
}
