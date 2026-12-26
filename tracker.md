# Tracker
Updated: 2026-12-26

## In Progress
- NOP feature: applied in this folder, **uncommitted** on top of `a83a7a7`. Database column is live. Waiting for `npm install`, a local check, then commit and push.

## Blocked
- `node_modules` is out of date (next 16.2.5, xlsx 0.18.5, no jspdf; `package.json` wants 16.5.3, 0.20.3 and jspdf) until `npm install` runs.
- "Forgot password?" (`app/login/page.tsx`, `app/reset-password/page.tsx`) needs its redirect URLs allowed in Supabase.

## To Do
1. Run `npm install`, then `npm run dev`. Sign in, then make and save one call with a NOP from a phone, and download the summary PDF.
2. In Supabase Auth, allow `http://localhost:3000/reset-password` and `https://<live site>/reset-password`, then test one reset email.
3. Commit and push `main`. This deploys the NOP feature.

### Later
- User to decide: turn off public sign-ups (open as of the security review), check backups, turn on leaked-password protection.
- User to supply display names for the 3 manager accounts (blank, so the heading uses the email).
- Create one real submanager account as a test.
- Delete unused `components/AuthGuard.tsx` if the user agrees.
- Privacy policy, error tracking, loading skeletons (a UI change).

## Done
- 2026-12-26 NOP: field when saving a call, on lead cards, call logs, CSV and analytics; sum per leader code; summary PDF (uncommitted). Database migration live.
- 2026-12-24 Speed, security and filter changes committed and pushed (`a83a7a7`).
- 2026-12-24 Lead filters stay until removed, also after a call, page reload, tab or file change (uncommitted).
- 2026-12-23 Phone UI, pushed: slim Data Requirements and Master file boxes, search icon, compact filters, stacked lead cards, name in heading.
- 2026-12-23 Three call statuses in code and Supabase.
- 2026-12-23 Speed pass, 10 app changes (uncommitted) plus access-rule rewrite S1 (live).
- 2026-12-23 Security pass, app items 1-8 (uncommitted) plus database rules D1-D4 (live).
