@AGENTS.md


# LeadTrack (call tracker)
Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Supabase, Recharts, xlsx.

- Commands: `npm run dev`, `npm run build`, `npm run lint`, `npx tsc --noEmit`
- Layout: `app/dashboard/page.tsx` (data loading, main screen), `components/`, `lib/`, `app/api/submanagers/route.ts` (server-only account creation), `supabase-schema.sql`
- Session handoff: `tracker.md`, `writeup.md`, `snapshots/`

## Standing rules
- Don't change the backend (Supabase, API) unless the user specifies it.
- Don't change the existing UI unless asked. It is phone-first and responsive on every device.
- Call statuses are only Positive, Negative, Not Picked (`lib/leadStatus.ts`). `Pending` is internal, for open calls.
- Pushing `main` deploys to production on Vercel. The user commits and pushes.
