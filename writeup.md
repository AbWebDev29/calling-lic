# Writeup
Decisions and non-obvious facts. Task status is in `tracker.md`.

## Decisions
- **Statuses:** Follow Up and Contacted became Positive, Wrong Number became Negative (user's choice). Originals are in the `status_backup` table; undo steps are in `supabase-status-migration.sql`.
- **Lead order:** `created_at`, then `id`. Rows from one upload share a timestamp, so without `id` pages overlapped and 98 of 2,935 leads went missing.
- **Queries name their columns:** add new ones to `LEAD_COLUMNS` / `LOG_COLUMNS` in `app/dashboard/page.tsx`.
- **xlsx and Analytics load on demand:** keep xlsx imports inside the handlers, not at the top of a file.
- **Lead list draws 100 rows at a time:** browser Ctrl+F finds only drawn rows; the app's search covers all.
- **Access rules use `(SELECT auth.uid())`:** evaluated once per query, not per row. Keep this form.
- **Submanager limits are enforced in the database:** they can change only lead status and call outcome/notes, and delete only Pending calls. To let them edit a new column, change `guard_lead_write` / `guard_call_log_update`.
- **Profiles are written only by `app/api/submanagers/route.ts`:** max 50 submanagers per manager.
- **xlsx comes from cdn.sheetjs.com:** npm has only 0.18.5, which has known flaws.
- **Filters are saved per user (`lib/savedView.ts`):** phones can reload the page after a call, which wiped them. Filters and status use localStorage, the open file uses sessionStorage, logout clears both. Search text is not saved. Adding a lead no longer clears filters.
- **Limits:** Excel 5 MB and 10,000 rows (`lib/excelLimits.ts`); passwords at least 8 characters (`lib/password.ts`).
- **NOP is stored on the call (`call_logs.nop`), optional, 0 or more:** a leader code's sum uses each agent's latest NOP (`lib/nop.ts`), so a repeat call replaces the number. In the summary PDF, agents and NOP go to the person who made the call, not the assigned submanager.
- **NOP works without its column:** the app loads and saves calls without NOP and warns when a number was dropped. The migration is `supabase-nop-migration.sql`.
- **jspdf loads on demand (`lib/summaryPdf.ts`):** its built-in fonts are Latin only, so other scripts print as `?`.

## Speed results (sample data, 2,935 leads, simulated delay)
| | Before | After |
|---|---|---|
| Dashboard JS+CSS, gzip | 525 KB | 281 KB |
| Leads visible | 4.1 s | 1.3 s |
| Search keystroke | 220-390 ms | about 20 ms |
| Requests per saved call | 7 | 2 |

## Known issues
- Not tested: real login, real phone, real reset email, real submanager creation.
- 3 lint errors remain from before the speed pass (count from that pass).
- Supabase runs in Tokyo (`ap-northeast-1`). Moving it needs a new project, so it was deferred.
- `FIX_DATABASE.md` is out of date and partly garbled. Use `supabase-schema.sql`.
- Don't merge branch `mobile-first-ui`: it is a redesign the user rejected.

## Links
- Supabase project ref: `uyzzgohbtmieuvgdnicb`
- UI clone for marking changes by comment: https://claude.ai/code/artifact/4c510a42-c747-4723-9e12-21cdd4559203
