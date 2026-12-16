
/*
# Spelling Bee User Data

Tables:
- profiles
- user_progress
- test_sessions

Security:
- Row Level Security enabled on all tables.
- Authenticated users can access only their own records.
- Authenticated users can delete their own saved sessions.
- Unauthenticated users cannot access user data.
*/

-- ==========================================
-- TABLES
-- ==========================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY
    REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_progress (
  user_id uuid PRIMARY KEY DEFAULT auth.uid()
    REFERENCES auth.users(id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  auto_mode boolean NOT NULL DEFAULT false,
  current_page integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.test_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  total_correct integer NOT NULL DEFAULT 0,
  total_incorrect integer NOT NULL DEFAULT 0,
  total_words integer NOT NULL DEFAULT 0,
  percentage integer NOT NULL DEFAULT 0,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  word_list text NOT NULL DEFAULT
    'canada-spelling-bee-2027-school-qualification'
);

-- ==========================================
-- ROW LEVEL SECURITY
-- ==========================================

ALTER TABLE public.profiles
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_progress
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.test_sessions
  ENABLE ROW LEVEL SECURITY;

-- ==========================================
-- PERMISSIONS
-- ==========================================

GRANT SELECT, INSERT, UPDATE
ON public.profiles
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.user_progress
TO authenticated;

GRANT SELECT, INSERT, DELETE
ON public.test_sessions
TO authenticated;

-- ==========================================
-- PROFILE POLICIES
-- ==========================================

DROP POLICY IF EXISTS "select_own_profile"
ON public.profiles;

CREATE POLICY "select_own_profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "insert_own_profile"
ON public.profiles;

CREATE POLICY "insert_own_profile"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "update_own_profile"
ON public.profiles;

CREATE POLICY "update_own_profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- ==========================================
-- PROGRESS POLICIES
-- ==========================================

DROP POLICY IF EXISTS "select_own_progress"
ON public.user_progress;

CREATE POLICY "select_own_progress"
ON public.user_progress
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_progress"
ON public.user_progress;

CREATE POLICY "insert_own_progress"
ON public.user_progress
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_progress"
ON public.user_progress;

CREATE POLICY "update_own_progress"
ON public.user_progress
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_progress"
ON public.user_progress;

CREATE POLICY "delete_own_progress"
ON public.user_progress
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ==========================================
-- SESSION HISTORY POLICIES
-- ==========================================

DROP POLICY IF EXISTS "select_own_sessions"
ON public.test_sessions;

CREATE POLICY "select_own_sessions"
ON public.test_sessions
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_sessions"
ON public.test_sessions;

CREATE POLICY "insert_own_sessions"
ON public.test_sessions
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- NEW: Allow users to delete their own sessions

DROP POLICY IF EXISTS "delete_own_sessions"
ON public.test_sessions;

CREATE POLICY "delete_own_sessions"
ON public.test_sessions
FOR DELETE
TO authenticated
USING (auth.uid() = user_id);
