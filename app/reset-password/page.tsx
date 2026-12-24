"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    // An expired link must not fall back to whoever is already signed in on this device.
    const linkFailed = new URLSearchParams(window.location.hash.slice(1)).has("error");
    // The client reads the emailed link's session from the address before this resolves.
    supabase.auth.getSession().then(({ data }) => {
      setEmail(linkFailed ? null : data.session?.user.email ?? null);
      setChecking(false);
    });
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
    } else {
      await supabase.auth.signOut({ scope: "others" });
      setDone(true);
    }
    setSaving(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 px-4">
      <div className="login-card w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden">
        <div className="px-8 pt-8 pb-6 bg-gradient-to-r from-slate-900 to-slate-800 text-white">
          <h1 className="text-3xl font-black mb-2">⚡ LeadTrack</h1>
          <p className="text-slate-300 text-sm">Set a new password</p>
        </div>
        <div className="p-8">
          {checking ? (
            <p className="text-sm text-slate-600">Checking your link…</p>
          ) : done ? (
            <>
              <p role="status" className="text-sm text-slate-700">Your password is changed. Other devices have been signed out.</p>
              <Link href="/dashboard" className="mt-5 block w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-center font-bold rounded-lg">Go to your leads</Link>
            </>
          ) : !email ? (
            <>
              <p role="alert" className="text-sm text-slate-700">This link has expired or was already used. Ask for a new one from the sign-in page.</p>
              <Link href="/login" className="mt-5 block w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-center font-bold rounded-lg">Go to sign in</Link>
            </>
          ) : (
            <form onSubmit={save} className="space-y-4">
              {error && <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}
              <p className="text-sm text-slate-600">For {email}</p>
              <div>
                <label htmlFor="new-password" className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">New password</label>
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  autoComplete="new-password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
                <p className="mt-2 text-xs text-slate-500">At least {MIN_PASSWORD_LENGTH} characters.</p>
              </div>
              <button type="submit" disabled={saving} className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white font-bold rounded-lg transition-colors">
                {saving ? "Saving..." : "Save password"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
