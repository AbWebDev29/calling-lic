-- 2. Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 3. Create leads table with your exact new insurance/marketing schema
CREATE TABLE IF NOT EXISTS leads (
  id           BIGSERIAL PRIMARY KEY,
  user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  agent_code   TEXT,
  mobile       TEXT,
  leader_code  TEXT,
  data1        TEXT,
  data2        TEXT,
  data3        TEXT,
  data4        TEXT,
  status       TEXT DEFAULT 'Not Picked',
  source       TEXT DEFAULT 'Manual',
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Create call_logs table
CREATE TABLE IF NOT EXISTS call_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lead_id     BIGINT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  lead_name   TEXT NOT NULL,
  company     TEXT,
  phone       TEXT,
  disposition TEXT DEFAULT 'Pending',
  notes       TEXT,
  called_at   TIMESTAMPTZ DEFAULT NOW(),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Enable Row Level Security (RLS)
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_logs ENABLE ROW LEVEL SECURITY;

-- 6. Create RLS Policies for leads
DROP POLICY IF EXISTS "Users can view their own leads" ON leads;
DROP POLICY IF EXISTS "Users can insert their own leads" ON leads;
DROP POLICY IF EXISTS "Users can update their own leads" ON leads;
DROP POLICY IF EXISTS "Users can delete their own leads" ON leads;
CREATE POLICY "Users can view their own leads" ON leads FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can insert their own leads" ON leads FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update their own leads" ON leads FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own leads" ON leads FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 7. Create RLS Policies for call_logs
DROP POLICY IF EXISTS "Users can view their own call logs" ON call_logs;
DROP POLICY IF EXISTS "Users can insert their own call logs" ON call_logs;
DROP POLICY IF EXISTS "Users can update their own call logs" ON call_logs;
DROP POLICY IF EXISTS "Users can delete their own call logs" ON call_logs;
CREATE POLICY "Users can view their own call logs" ON call_logs FOR SELECT USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can insert their own call logs" ON call_logs FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can update their own call logs" ON call_logs FOR UPDATE USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Users can delete their own call logs" ON call_logs FOR DELETE USING ((SELECT auth.uid()) = user_id);

-- 8. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_leads_user_id ON leads(user_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_call_logs_user_id ON call_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_call_logs_lead_id ON call_logs(lead_id);
CREATE INDEX IF NOT EXISTS idx_call_logs_disposition ON call_logs(disposition);
CREATE INDEX IF NOT EXISTS idx_call_logs_called_at ON call_logs(called_at);

-- Role and assignment support. Existing accounts become managers.
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('manager', 'submanager')) DEFAULT 'manager',
  manager_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE leads ADD COLUMN IF NOT EXISTS manager_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS submanager_id UUID REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS submanager_name TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS agent_code TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS mobile TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS data1 TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS data2 TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS data3 TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS data4 TEXT;

-- Migrate prior lead field names without losing their values, then remove the old columns.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'email') THEN
    EXECUTE 'UPDATE public.leads SET agent_code = COALESCE(NULLIF(agent_code, ''''), email)';
    ALTER TABLE public.leads DROP COLUMN email;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'phone') THEN
    EXECUTE 'UPDATE public.leads SET mobile = COALESCE(NULLIF(mobile, ''''), phone)';
    ALTER TABLE public.leads DROP COLUMN phone;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'nop') THEN
    EXECUTE 'UPDATE public.leads SET data1 = COALESCE(data1, nop::text)';
    ALTER TABLE public.leads DROP COLUMN nop;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'prem') THEN
    EXECUTE 'UPDATE public.leads SET data2 = COALESCE(data2, prem::text)';
    ALTER TABLE public.leads DROP COLUMN prem;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'utsaav') THEN
    EXECUTE 'UPDATE public.leads SET data3 = COALESCE(data3, utsaav::text)';
    ALTER TABLE public.leads DROP COLUMN utsaav;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'ulip') THEN
    EXECUTE 'UPDATE public.leads SET data4 = COALESCE(data4, ulip::text)';
    ALTER TABLE public.leads DROP COLUMN ulip;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'cat1') THEN
    ALTER TABLE public.leads DROP COLUMN cat1;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'leads' AND column_name = 'cat2') THEN
    ALTER TABLE public.leads DROP COLUMN cat2;
  END IF;
END $$;
UPDATE leads SET manager_id = user_id WHERE manager_id IS NULL;
COMMENT ON COLUMN leads.submanager_name IS 'Submanager assignment imported from the master Excel subManagerName column; matched against profiles.name.';

CREATE TABLE IF NOT EXISTS master_files (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  manager_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS file_id UUID REFERENCES master_files(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.enforce_lead_file_manager()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.file_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.master_files f WHERE f.id = NEW.file_id AND f.manager_id = NEW.manager_id
  ) THEN
    RAISE EXCEPTION 'Lead file must belong to the same manager';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS leads_file_manager_check ON leads;
CREATE TRIGGER leads_file_manager_check
BEFORE INSERT OR UPDATE OF file_id, manager_id ON leads
FOR EACH ROW EXECUTE FUNCTION public.enforce_lead_file_manager();

-- Keep preexisting imported leads available under one archived file per manager.
WITH archived_files AS (
  INSERT INTO master_files (manager_id, file_name, row_count, uploaded_at)
  SELECT manager_id, 'Previously uploaded master data', COUNT(*)::INTEGER, COALESCE(MIN(created_at), NOW())
  FROM leads
  WHERE manager_id IS NOT NULL AND file_id IS NULL
  GROUP BY manager_id
  RETURNING id, manager_id
)
UPDATE leads l SET file_id = f.id
FROM archived_files f
WHERE l.manager_id = f.manager_id AND l.file_id IS NULL;

-- Link existing master rows to submanager accounts by name, case-insensitively.
UPDATE leads l
SET submanager_id = p.id
FROM profiles p
WHERE p.role = 'submanager'
  AND p.manager_id = l.manager_id
  AND lower(btrim(p.name)) = lower(btrim(l.submanager_name))
  AND l.submanager_id IS NULL;

ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS manager_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS nop INTEGER;
ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS file_id UUID REFERENCES master_files(id) ON DELETE SET NULL;
UPDATE call_logs c SET manager_id = l.manager_id FROM leads l WHERE c.lead_id = l.id AND c.manager_id IS NULL;
UPDATE call_logs c SET file_id = l.file_id FROM leads l WHERE c.lead_id = l.id AND c.file_id IS NULL;

CREATE OR REPLACE FUNCTION public.create_manager_profile()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name, role)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'name', ''), 'manager')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.create_manager_profile();

INSERT INTO profiles (id, email, name, role)
SELECT id, email, COALESCE(raw_user_meta_data->>'name', ''), 'manager' FROM auth.users
ON CONFLICT (id) DO NOTHING;

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Profile self or manager access" ON profiles;
CREATE POLICY "Profile self or manager access" ON profiles FOR SELECT
USING (id = (SELECT auth.uid()) OR manager_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Managers can update their submanager profiles" ON profiles;
CREATE POLICY "Managers can update their submanager profiles" ON profiles FOR UPDATE
USING (manager_id = (SELECT auth.uid())) WITH CHECK (manager_id = (SELECT auth.uid()));

ALTER TABLE master_files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Managers and assigned submanagers view master files" ON master_files;
CREATE POLICY "Managers and assigned submanagers view master files" ON master_files FOR SELECT
USING (
  manager_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM leads l
    WHERE l.file_id = master_files.id
      AND (
        l.submanager_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = 'submanager'
            AND p.manager_id = l.manager_id
            AND lower(btrim(p.name)) = lower(btrim(COALESCE(l.submanager_name, '')))
        )
      )
  )
);
DROP POLICY IF EXISTS "Managers insert master files" ON master_files;
CREATE POLICY "Managers insert master files" ON master_files FOR INSERT
WITH CHECK (manager_id = (SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = 'manager'
));
DROP POLICY IF EXISTS "Managers delete master files" ON master_files;
CREATE POLICY "Managers delete master files" ON master_files FOR DELETE
USING (manager_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can view their own leads" ON leads;
DROP POLICY IF EXISTS "Users can insert their own leads" ON leads;
DROP POLICY IF EXISTS "Users can update their own leads" ON leads;
DROP POLICY IF EXISTS "Users can delete their own leads" ON leads;
DROP POLICY IF EXISTS "Managers and assigned submanagers view leads" ON leads;
DROP POLICY IF EXISTS "Managers insert leads" ON leads;
DROP POLICY IF EXISTS "Managers and assigned submanagers update leads" ON leads;
DROP POLICY IF EXISTS "Managers delete leads" ON leads;
CREATE POLICY "Managers and assigned submanagers view leads" ON leads FOR SELECT
USING (
  manager_id = (SELECT auth.uid())
  OR submanager_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.role = 'submanager'
      AND p.manager_id = leads.manager_id
      AND lower(btrim(p.name)) = lower(btrim(COALESCE(leads.submanager_name, '')))
  )
);
CREATE POLICY "Managers insert leads" ON leads FOR INSERT
WITH CHECK (
  manager_id = (SELECT auth.uid()) AND user_id = (SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = 'manager')
);
CREATE POLICY "Managers and assigned submanagers update leads" ON leads FOR UPDATE
USING (
  manager_id = (SELECT auth.uid())
  OR submanager_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.role = 'submanager'
      AND p.manager_id = leads.manager_id
      AND lower(btrim(p.name)) = lower(btrim(COALESCE(leads.submanager_name, '')))
  )
)
WITH CHECK (
  manager_id = (SELECT auth.uid())
  OR submanager_id = (SELECT auth.uid())
  OR EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = (SELECT auth.uid()) AND p.role = 'submanager'
      AND p.manager_id = leads.manager_id
      AND lower(btrim(p.name)) = lower(btrim(COALESCE(leads.submanager_name, '')))
  )
);
CREATE POLICY "Managers delete leads" ON leads FOR DELETE
USING (manager_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can view their own call logs" ON call_logs;
DROP POLICY IF EXISTS "Users can insert their own call logs" ON call_logs;
DROP POLICY IF EXISTS "Users can update their own call logs" ON call_logs;
DROP POLICY IF EXISTS "Users can delete their own call logs" ON call_logs;
DROP POLICY IF EXISTS "Caller and manager view call logs" ON call_logs;
DROP POLICY IF EXISTS "Caller inserts call logs for assigned leads" ON call_logs;
DROP POLICY IF EXISTS "Caller and manager update call logs" ON call_logs;
DROP POLICY IF EXISTS "Caller and manager delete call logs" ON call_logs;
CREATE POLICY "Caller and manager view call logs" ON call_logs FOR SELECT
USING (user_id = (SELECT auth.uid()) OR manager_id = (SELECT auth.uid()));
CREATE POLICY "Caller inserts call logs for assigned leads" ON call_logs FOR INSERT
WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM leads l WHERE l.id = call_logs.lead_id AND l.manager_id = call_logs.manager_id
    AND l.file_id IS NOT DISTINCT FROM call_logs.file_id
    AND (
      l.submanager_id = (SELECT auth.uid())
      OR l.manager_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = 'submanager'
          AND p.manager_id = l.manager_id
          AND lower(btrim(p.name)) = lower(btrim(COALESCE(l.submanager_name, '')))
      )
    )
));
CREATE POLICY "Caller and manager update call logs" ON call_logs FOR UPDATE
USING (user_id = (SELECT auth.uid()) OR manager_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()) OR manager_id = (SELECT auth.uid()));
CREATE POLICY "Caller and manager delete call logs" ON call_logs FOR DELETE
USING (user_id = (SELECT auth.uid()) OR manager_id = (SELECT auth.uid()));

CREATE INDEX IF NOT EXISTS idx_leads_manager_id ON leads(manager_id);
CREATE INDEX IF NOT EXISTS idx_leads_submanager_id ON leads(submanager_id);
CREATE INDEX IF NOT EXISTS idx_call_logs_manager_id ON call_logs(manager_id);
CREATE INDEX IF NOT EXISTS idx_leads_file_id ON leads(file_id);
CREATE INDEX IF NOT EXISTS idx_call_logs_file_id ON call_logs(file_id);
CREATE INDEX IF NOT EXISTS idx_master_files_manager_id ON master_files(manager_id);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'leads') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.leads;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'call_logs') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.call_logs;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'master_files') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.master_files;
  END IF;
END $$;

-- Security rules. Keep this section last: it tightens the policies created above.

-- Submanagers can change only a lead's status. Leads never move between managers, and can be
-- assigned only to the manager's own submanagers. SQL editor and service-role calls have no
-- auth.uid(), so only the assignment check applies to them.
CREATE OR REPLACE FUNCTION public.guard_lead_write()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller UUID := auth.uid();
BEGIN
  IF TG_OP = 'UPDATE' AND caller IS NOT NULL THEN
    IF OLD.manager_id IS DISTINCT FROM caller THEN
      IF to_jsonb(NEW) - 'status' - 'updated_at' IS DISTINCT FROM to_jsonb(OLD) - 'status' - 'updated_at' THEN
        RAISE EXCEPTION 'Only the status of an assigned lead can be changed' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.manager_id IS DISTINCT FROM OLD.manager_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'A lead cannot be moved to another account' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.submanager_id IS NOT NULL
    AND (TG_OP = 'INSERT' OR NEW.submanager_id IS DISTINCT FROM OLD.submanager_id OR NEW.manager_id IS DISTINCT FROM OLD.manager_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.submanager_id AND p.role = 'submanager' AND p.manager_id = NEW.manager_id
    ) THEN
    RAISE EXCEPTION 'A lead can be assigned only to the manager''s own submanagers' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS leads_guard_write ON leads;
CREATE TRIGGER leads_guard_write BEFORE INSERT OR UPDATE ON leads
FOR EACH ROW EXECUTE FUNCTION public.guard_lead_write();

-- After a call is logged, only its outcome, notes and NOP can change. Clearing file_id stays possible
-- because deleting a master file does that.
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
DROP TRIGGER IF EXISTS call_logs_guard_update ON call_logs;
CREATE TRIGGER call_logs_guard_update BEFORE UPDATE ON call_logs
FOR EACH ROW EXECUTE FUNCTION public.guard_call_log_update();

DROP POLICY IF EXISTS "Caller and manager delete call logs" ON call_logs;
CREATE POLICY "Caller and manager delete call logs" ON call_logs FOR DELETE
USING (
  manager_id = (SELECT auth.uid())
  OR (user_id = (SELECT auth.uid()) AND disposition = 'Pending')
);

-- Accounts are created and changed only by the server route.
DROP POLICY IF EXISTS "Managers can update their submanager profiles" ON profiles;

ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_status_check;
ALTER TABLE leads ADD CONSTRAINT leads_status_check CHECK (status IN ('Positive', 'Negative', 'Not Picked'));
ALTER TABLE call_logs DROP CONSTRAINT IF EXISTS call_logs_disposition_check;
ALTER TABLE call_logs ADD CONSTRAINT call_logs_disposition_check CHECK (disposition IN ('Pending', 'Positive', 'Negative', 'Not Picked'));
ALTER TABLE call_logs DROP CONSTRAINT IF EXISTS call_logs_nop_check;
ALTER TABLE call_logs ADD CONSTRAINT call_logs_nop_check CHECK (nop >= 0);

REVOKE ALL ON leads, call_logs, master_files, profiles FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON leads, call_logs, master_files, profiles FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON profiles FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.create_manager_profile(), public.enforce_lead_file_manager(), public.guard_lead_write(), public.guard_call_log_update() FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF to_regclass('public.status_backup') IS NOT NULL THEN
    REVOKE ALL ON public.status_backup FROM anon, authenticated;
  END IF;
END $$;
