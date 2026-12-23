-- Reduces call statuses to Positive, Negative and Not Picked.
-- Safe to run more than once. Keep the mapping in step with lib/leadStatus.ts.

-- 1. Keep every status this changes, so it can be undone.
CREATE TABLE IF NOT EXISTS status_backup (
  table_name TEXT NOT NULL,
  row_id     BIGINT NOT NULL,
  old_status TEXT,
  saved_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (table_name, row_id)
);
ALTER TABLE status_backup ENABLE ROW LEVEL SECURITY; -- no policies: only the dashboard can read it

INSERT INTO status_backup (table_name, row_id, old_status)
SELECT 'leads', id, status FROM leads
WHERE status IS NULL OR status NOT IN ('Positive', 'Negative', 'Not Picked')
UNION ALL
SELECT 'call_logs', id, disposition FROM call_logs
WHERE disposition IS NULL OR disposition NOT IN ('Positive', 'Negative', 'Not Picked', 'Pending')
ON CONFLICT DO NOTHING;

-- 2. Move old statuses to the three that remain.
UPDATE leads SET status = CASE
  WHEN lower(btrim(status)) IN ('positive', 'interested', 'follow up', 'contacted') THEN 'Positive'
  WHEN lower(btrim(status)) IN ('negative', 'not interested', 'do not call', 'wrong number') THEN 'Negative'
  ELSE 'Not Picked'
END
WHERE status IS NULL OR status NOT IN ('Positive', 'Negative', 'Not Picked');

-- Pending marks a call that is still open. The app never offers it as a choice.
UPDATE call_logs SET disposition = CASE
  WHEN lower(btrim(disposition)) IN ('positive', 'interested', 'follow up', 'contacted') THEN 'Positive'
  WHEN lower(btrim(disposition)) IN ('negative', 'not interested', 'do not call', 'wrong number') THEN 'Negative'
  ELSE 'Not Picked'
END
WHERE disposition IS NULL OR disposition NOT IN ('Positive', 'Negative', 'Not Picked', 'Pending');

ALTER TABLE leads ALTER COLUMN status SET DEFAULT 'Not Picked';

-- 3. Refuse any other status. Run this only once the three-status app is live:
--    the older app still saves Contacted and Follow Up, and those saves would fail.
ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_status_check;
ALTER TABLE leads ADD CONSTRAINT leads_status_check
  CHECK (status IS NOT NULL AND status IN ('Positive', 'Negative', 'Not Picked'));
ALTER TABLE call_logs DROP CONSTRAINT IF EXISTS call_logs_disposition_check;
ALTER TABLE call_logs ADD CONSTRAINT call_logs_disposition_check
  CHECK (disposition IS NOT NULL AND disposition IN ('Positive', 'Negative', 'Not Picked', 'Pending'));

-- To undo: drop both constraints, then
-- UPDATE leads l SET status = b.old_status FROM status_backup b WHERE b.table_name = 'leads' AND b.row_id = l.id;
-- UPDATE call_logs c SET disposition = b.old_status FROM status_backup b WHERE b.table_name = 'call_logs' AND b.row_id = c.id;
