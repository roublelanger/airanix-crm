-- Lock the CRM database. Run in Supabase -> SQL Editor, in TWO steps.
--
-- Background: the "anon" key is public (it ships inside the website's JavaScript)
-- and, with row-level security off, it can read and change every table directly,
-- bypassing the CRM entirely. Supabase signups are also open and auto-confirmed.
-- Also: in Supabase go to Authentication -> Sign In / Providers -> Email and turn
-- OFF "Allow new users to sign up" (admin-created users keep working).


-- ============================================================================
-- STEP A: run BEFORE deploying the new code.
-- Gives every existing login (Karan and Priya had none) a crm_users profile, so
-- the new API check recognises them as staff. Safe to run more than once.
-- ============================================================================
INSERT INTO public.crm_users (id, email, name, role)
SELECT u.id, u.email, split_part(u.email, '@', 1), 'sales'
FROM auth.users u
WHERE u.email LIKE '%@airanix.com'
  AND u.id NOT IN (SELECT id FROM public.crm_users);


-- ============================================================================
-- STEP B: run AFTER the new code is deployed and you have confirmed the CRM works.
-- (Running it earlier makes the live CRM show empty data, because the old code
-- reads with the public key.)
-- The server-side key bypasses RLS, so the CRM keeps working. The only table the
-- browser reads directly is crm_users (the logged-in user's own profile), so
-- logged-in users get read access to that one table and nothing else.
-- ============================================================================
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "staff can read crm_users" ON public.crm_users;
CREATE POLICY "staff can read crm_users"
  ON public.crm_users
  FOR SELECT
  TO authenticated
  USING (true);

-- Verify (every row should show rowsecurity = true):
--   SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
