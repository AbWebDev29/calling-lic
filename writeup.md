# Write-up

## Decisions
- **[2026-12-23] Three statuses.** Follow Up, Contacted and Interested became Positive. Wrong Number, Not Interested and Do Not Call became Negative. New, No Answer and Voicemail became Not Picked. `lib/leadStatus.ts` and `supabase-status-migration.sql` hold the same mapping.
- **[2026-12-23] Status constraint waits for deployment.** The older app still saves Contacted and Follow Up, and a constraint would make those saves fail.
- **[2026-12-23] "Fast API" was read as faster API calls**, not a Python FastAPI service, because the backend was off limits.
- **[2026-12-23] No chart library.** Analytics uses CSS bars, so `recharts` and `date-fns` were removed.

## Data flow
1. `AuthGuard` reads the stored session. RLS checks the token on every query.
2. Profile, files and submanagers load together, then leads and calls for the newest file.
3. Pages of 1,000 rows load four at a time after the first, sorted by date and then id.
4. Saving a call updates the rows on screen. Realtime patches single rows and groups bulk changes into one reload.
5. Lists draw 40 rows and add more on scroll.

## Performance
Local production build, mock API with 150 ms delay, 3,200 leads, 390px viewport, 4x CPU slowdown, two runs each.

| Measure | Before | After |
| :--- | ---: | ---: |
| Leads visible | 13.4 to 14.5 s | 1.1 to 1.3 s |
| JavaScript downloaded | 468 KB | 221 KB |
| Search response | about 1,420 ms | 77 to 110 ms |

## Gotchas
- `leads` has no `company` column. `call_logs.company` is always blank, so only the CSV export keeps it.
- Dismissing the call sheet deletes the call record, so Escape and Android back do not close it.
