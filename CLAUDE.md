@AGENTS.md

# LeadTrack (calling-lic)
- Phone-first call tracker for insurance leads. Next.js 16, React 19, Tailwind 4, Supabase (Postgres, Auth, Realtime). No separate backend.
- **Do not change the backend** (`app/api/`, `supabase-*.sql`, RLS, the live database) unless the user asks for that change.

## Where things are
- `components/Workspace.tsx`: signed-in screen, tabs, data loading, realtime, call flow
- `components/LeadsTable.tsx`, `CallLogs.tsx`, `Analytics.tsx`, `PeopleAccess.tsx`: one file per tab
- `lib/workspace.ts`: every read query. `lib/types.ts`: shared types. `lib/leadStatus.ts`: call statuses
- `app/globals.css`: all colours, sizes and layout. Tokens are at the top

## Rules
- Call statuses are only Positive, Negative and Not Picked. `Pending` is internal, for a call still in progress.
- Style phones first in the base rules. Larger screens go in the 640px and 1000px media queries.
- Keep each `data-ui` id on its element. The UI map refers to them, so "L3" means `data-ui="L3"`.
- Load `xlsx` with `import()` only when it is used.

## Commands
- `npm run dev`, `npm run build`, `npm run lint`, `npx tsc --noEmit`

## Session handoff
- State lives in `tracker.md` (tasks), `writeup.md` (decisions) and `snapshots/` (dated summaries). Read the first two before starting.
