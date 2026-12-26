-- Adds NOP to call logs. Existing calls keep an empty NOP. Safe to run more than once.
ALTER TABLE public.call_logs ADD COLUMN IF NOT EXISTS nop INTEGER;
ALTER TABLE public.call_logs DROP CONSTRAINT IF EXISTS call_logs_nop_check;
ALTER TABLE public.call_logs ADD CONSTRAINT call_logs_nop_check CHECK (nop >= 0);

-- Same rule as before, with nop added to what can change after a call is logged.
CREATE OR REPLACE FUNCTION public.guard_call_log_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller UUID := auth.uid();
  editable TEXT[] := ARRAY['disposition', 'notes', 'nop'];
BEGIN
  IF caller IS NULL THEN RETURN NEW; END IF;
  IF NEW.file_id IS NULL AND OLD.manager_id = caller THEN editable := editable || 'file_id'::TEXT; END IF;
  IF to_jsonb(NEW) - editable IS DISTINCT FROM to_jsonb(OLD) - editable THEN
    RAISE EXCEPTION 'Only the outcome, notes and NOP of a call can be changed' USING ERRCODE = '42501';
  END IF;
  -- Otherwise a finished call could be set back to Pending and then deleted.
  IF NEW.disposition = 'Pending' AND OLD.disposition IS DISTINCT FROM 'Pending' AND OLD.manager_id IS DISTINCT FROM caller THEN
    RAISE EXCEPTION 'A finished call cannot be reopened' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
