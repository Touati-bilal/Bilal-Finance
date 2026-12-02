-- Bilal Finance — cloud schema with Row Level Security
-- All tables are prefixed bf_ so they never collide with existing project tables.
-- Every personal record has user_id referencing auth.users(id) and RLS restricts access to the owner.

-- 1. Profiles
CREATE TABLE IF NOT EXISTS bf_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  currency text NOT NULL DEFAULT 'MAD',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. User settings (one row per user). aiApiKey is NEVER stored in the database.
CREATE TABLE IF NOT EXISTS bf_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  monthly_salary numeric(14,2) NOT NULL DEFAULT 0,
  default_savings_goal numeric(14,2) NOT NULL DEFAULT 0,
  categories text[] NOT NULL DEFAULT '{}',
  default_budget_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  gemini_model text NOT NULL DEFAULT 'gemini-2.5-flash',
  ai_key_storage text NOT NULL DEFAULT 'session' CHECK (ai_key_storage IN ('local','session')),
  selected_month text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Transactions (income, expense, savings, debt payment)
CREATE TABLE IF NOT EXISTS bf_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('income','expense','savings','debt_payment')),
  title text NOT NULL DEFAULT '',
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  category text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  transaction_date date NOT NULL,
  debt_id uuid,
  goal_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  source_id text,
  UNIQUE (user_id, source_id)
);
CREATE INDEX IF NOT EXISTS bf_transactions_user_date_idx ON bf_transactions (user_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS bf_transactions_user_type_idx ON bf_transactions (user_id, type);

-- 4. Month records / budgets
CREATE TABLE IF NOT EXISTS bf_months (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month_key text NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  income numeric(14,2) NOT NULL DEFAULT 0,
  savings_goal numeric(14,2) NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  best_decisions text NOT NULL DEFAULT '',
  mistakes text NOT NULL DEFAULT '',
  budget_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, month_key)
);

-- 5. Debts and credits
CREATE TABLE IF NOT EXISTS bf_debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  initial_amount numeric(14,2) NOT NULL CHECK (initial_amount >= 0),
  monthly_payment numeric(14,2) NOT NULL DEFAULT 0,
  start_date date,
  expected_end_date date,
  creditor text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  source_id text,
  UNIQUE (user_id, source_id)
);

-- 6. Savings goals
CREATE TABLE IF NOT EXISTS bf_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  target_amount numeric(14,2) NOT NULL CHECK (target_amount >= 0),
  creation_date date,
  target_date date,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','paused')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  source_id text,
  UNIQUE (user_id, source_id)
);

-- 7. Monthly reports (generated snapshots)
CREATE TABLE IF NOT EXISTS bf_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month_key text NOT NULL,
  content text NOT NULL,
  model text NOT NULL DEFAULT '',
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, month_key)
);

-- Enable RLS on every table
ALTER TABLE bf_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bf_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bf_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bf_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE bf_debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bf_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE bf_reports ENABLE ROW LEVEL SECURITY;

-- RLS policies: owners only (idempotent so the migration can be replayed safely)
DROP POLICY IF EXISTS "own_profiles_select" ON bf_profiles;
DROP POLICY IF EXISTS "own_profiles_insert" ON bf_profiles;
DROP POLICY IF EXISTS "own_profiles_update" ON bf_profiles;
DROP POLICY IF EXISTS "own_profiles_delete" ON bf_profiles;
CREATE POLICY "own_profiles_select" ON bf_profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "own_profiles_insert" ON bf_profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "own_profiles_update" ON bf_profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "own_profiles_delete" ON bf_profiles FOR DELETE TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "own_settings_select" ON bf_settings;
DROP POLICY IF EXISTS "own_settings_insert" ON bf_settings;
DROP POLICY IF EXISTS "own_settings_update" ON bf_settings;
DROP POLICY IF EXISTS "own_settings_delete" ON bf_settings;
CREATE POLICY "own_settings_select" ON bf_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_settings_insert" ON bf_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_settings_update" ON bf_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_settings_delete" ON bf_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_transactions_select" ON bf_transactions;
DROP POLICY IF EXISTS "own_transactions_insert" ON bf_transactions;
DROP POLICY IF EXISTS "own_transactions_update" ON bf_transactions;
DROP POLICY IF EXISTS "own_transactions_delete" ON bf_transactions;
CREATE POLICY "own_transactions_select" ON bf_transactions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_transactions_insert" ON bf_transactions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_transactions_update" ON bf_transactions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_transactions_delete" ON bf_transactions FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_months_select" ON bf_months;
DROP POLICY IF EXISTS "own_months_insert" ON bf_months;
DROP POLICY IF EXISTS "own_months_update" ON bf_months;
DROP POLICY IF EXISTS "own_months_delete" ON bf_months;
CREATE POLICY "own_months_select" ON bf_months FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_months_insert" ON bf_months FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_months_update" ON bf_months FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_months_delete" ON bf_months FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_debts_select" ON bf_debts;
DROP POLICY IF EXISTS "own_debts_insert" ON bf_debts;
DROP POLICY IF EXISTS "own_debts_update" ON bf_debts;
DROP POLICY IF EXISTS "own_debts_delete" ON bf_debts;
CREATE POLICY "own_debts_select" ON bf_debts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_debts_insert" ON bf_debts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_debts_update" ON bf_debts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_debts_delete" ON bf_debts FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_goals_select" ON bf_goals;
DROP POLICY IF EXISTS "own_goals_insert" ON bf_goals;
DROP POLICY IF EXISTS "own_goals_update" ON bf_goals;
DROP POLICY IF EXISTS "own_goals_delete" ON bf_goals;
CREATE POLICY "own_goals_select" ON bf_goals FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_goals_insert" ON bf_goals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_goals_update" ON bf_goals FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_goals_delete" ON bf_goals FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_reports_select" ON bf_reports;
DROP POLICY IF EXISTS "own_reports_insert" ON bf_reports;
DROP POLICY IF EXISTS "own_reports_update" ON bf_reports;
DROP POLICY IF EXISTS "own_reports_delete" ON bf_reports;
CREATE POLICY "own_reports_select" ON bf_reports FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own_reports_insert" ON bf_reports FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_reports_update" ON bf_reports FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own_reports_delete" ON bf_reports FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Auto-create profile + settings on signup
CREATE OR REPLACE FUNCTION bf_handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.bf_profiles (id, display_name, currency)
  VALUES (NEW.id, coalesce(NEW.raw_user_meta_data->>'display_name', ''), 'MAD')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.bf_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Only remove the old trigger name when it belongs to Bilal Finance. This
-- project may be shared with another application, so never drop an unrelated
-- auth.users trigger.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE t.tgname = 'on_auth_user_created'
      AND t.tgrelid = 'auth.users'::regclass
      AND p.proname = 'bf_handle_new_user'
  ) THEN
    DROP TRIGGER on_auth_user_created ON auth.users;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS bf_on_auth_user_created ON auth.users;
CREATE TRIGGER bf_on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION bf_handle_new_user();
