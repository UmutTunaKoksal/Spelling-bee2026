/*
# Spelling bee user data: profiles, progress, sessions

1. New Tables
- `profiles`: one row per user, keyed by the Supabase auth user id.
  - `username` (text, unique, not null) - the public name used to sign in.
  - `created_at` (timestamp) - when the account was created.
- `user_progress`: each user's current in-progress test state (one row per user).
  - `user_id` (uuid, primary key, references auth.users, defaults to the signed-in user)
  - `answers` (jsonb, not null, default '{}') - map of word number -> answer record
  - `auto_mode` (boolean, not null, default false) - auto-advance preference
  - `current_page` (integer, default 1) - page the user is on, for resume
  - `updated_at` (timestamp) - last change time
- `test_sessions`: a history row created every time a test is finished or reset.
  - `id` (uuid, primary key)
  - `user_id` (uuid, not null, references auth.users, defaults to the signed-in user)
  - `completed_at` (timestamp, default now) - when the session was saved
  - `total_correct` (integer, not null, default 0)
  - `total_incorrect` (integer, not null, default 0)
  - `total_words` (integer, not null, default 0) - word list size at the time
  - `percentage` (integer, not null, default 0)
  - `answers` (jsonb, not null, default '{}') - the full answer sheet for that run
  - `word_list` (text, not null) - identifier of the word list used

2. Security
- Enable RLS on all three tables.
- Grants: SELECT/INSERT/UPDATE on profiles and user_progress; SELECT/INSERT on
  test_sessions - all to `authenticated` only. `anon` has no access.
- Owner-scoped policies using auth.uid(), four per table (no FOR ALL).
- No anon policies: unauthenticated visitors can never read user data.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_progress (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  auto_mode boolean NOT NULL DEFAULT false,
  current_page integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS test_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  total_correct integer NOT NULL DEFAULT 0,
  total_incorrect integer NOT NULL DEFAULT 0,
  total_words integer NOT NULL DEFAULT 0,
  percentage integer NOT NULL DEFAULT 0,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  word_list text NOT NULL DEFAULT 'canada-spelling-bee-2027-school-qualification'
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE test_sessions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON user_progress TO authenticated;
GRANT SELECT, INSERT ON test_sessions TO authenticated;

DROP POLICY IF EXISTS "select_own_profile" ON profiles;
CREATE POLICY "select_own_profile" ON profiles FOR SELECT
TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "insert_own_profile" ON profiles;
CREATE POLICY "insert_own_profile" ON profiles FOR INSERT
TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "update_own_profile" ON profiles;
CREATE POLICY "update_own_profile" ON profiles FOR UPDATE
TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "select_own_progress" ON user_progress;
CREATE POLICY "select_own_progress" ON user_progress FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_progress" ON user_progress;
CREATE POLICY "insert_own_progress" ON user_progress FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_progress" ON user_progress;
CREATE POLICY "update_own_progress" ON user_progress FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_progress" ON user_progress;
CREATE POLICY "delete_own_progress" ON user_progress FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_sessions" ON test_sessions;
CREATE POLICY "select_own_sessions" ON test_sessions FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_sessions" ON test_sessions;
CREATE POLICY "insert_own_sessions" ON test_sessions FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);
