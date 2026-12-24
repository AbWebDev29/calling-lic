"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
      <h1 className="text-2xl font-black text-slate-900">This page stopped working</h1>
      <p className="text-sm text-slate-600">Saved leads and calls are not affected.</p>
      <button type="button" onClick={() => retry()} className="mt-2 rounded-lg bg-indigo-600 px-5 py-2.5 font-bold text-white hover:bg-indigo-700">Try again</button>
    </main>
  );
}
