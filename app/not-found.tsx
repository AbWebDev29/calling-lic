import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 px-6 text-center">
      <h1 className="text-2xl font-black text-slate-900">Page not found</h1>
      <p className="text-sm text-slate-600">This link is wrong, or the page has moved.</p>
      <Link href="/dashboard" className="mt-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700">Go to your leads</Link>
    </main>
  );
}
