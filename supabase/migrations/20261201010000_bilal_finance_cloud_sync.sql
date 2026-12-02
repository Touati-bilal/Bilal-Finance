-- Bilal Finance — cloud sync hardening
-- Adds client-id based de-duplication, categories, typed reporting views,
-- updated_at triggers and realtime publication for every finance table.
--
-- Design notes:
--   * bf_transactions is the single financial ledger. Its `type` column
--     distinguishes income, expenses, savings deposits and debt repayments.
--     Typed, security-invoker views below expose the same records under the
--     domain names requested by the product spec (income_records, expenses,
--     debt_repayments, savings_contributions).
--   * `source_id` is the stable id generated on the client. Database rows keep
--     an internal uuid primary key, while (user_id, source_id) is unique. This
--     makes every write idempotent: importing the same local data twice can
--     never create duplicate transactions.
--   * Every table is protected by RLS with owner-only SELECT/INSERT/UPDATE/DELETE
--     policies. Anonymous requests have no table privileges and auth.uid() is
--     null outside an authenticated session.

-- ---------------------------------------------------------------------------
-- 1. Stable client identifiers
-- ---------------------------------------------------------------------------
ALTER TABLE bf_transactions ADD COLUMN IF NOT EXISTS debt_source_id text;
ALTER TABLE bf_transactions ADD COLUMN IF NOT EXISTS goal_source_id text;

-- Preserve links from older rows (if any) that referenced the internal uuid.
UPDATE bf_transactions t
SET debt_source_id = d.source_id
FROM bf_debts d
WHERE t.debt_id = d.id
  AND t.debt_source_id IS NULL
  AND d.source_id IS NOT NULL;

UPDATE bf_transactions t
SET goal_source_id = g.source_id
FROM bf_goals g
WHERE t.goal_id = g.id
  AND t.goal_source_id IS NULL
  AND g.source_id IS NOT NULL;

-- Fill missing source ids from the internal uuid, then enforce NOT NULL so the
-- unique constraint is reliable (NULL values would otherwise bypass it).
UPDATE bf_transactions SET source_id = id::text WHERE source_id IS NULL;
UPDATE bf_debts SET source_id = id::text WHERE source_id IS NULL;
UPDATE bf_goals SET source_id = id::text WHERE source_id IS NULL;

ALTER TABLE bf_transactions ALTER COLUMN source_id SET NOT NULL;
ALTER TABLE bf_debts ALTER COLUMN source_id SET NOT NULL;
ALTER TABLE bf_goals ALTER COLUMN source_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS bf_transactions_user_source_idx ON bf_transactions (user_id, source_id);
CREATE INDEX IF NOT EXISTS bf_transactions_debt_source_idx ON bf_transactions (user_id, debt_source_id);
CREATE INDEX IF NOT EXISTS bf_transactions_goal_source_idx ON bf_transactions (user_id, goal_source_id);
CREATE INDEX IF NOT EXISTS bf_debts_user_source_idx ON bf_debts (user_id, source_id);
CREATE INDEX IF NOT EXISTS bf_goals_user_source_idx ON bf_goals (user_id, source_id);

-- ---------------------------------------------------------------------------
-- 2. Categories
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bf_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_id text NOT NULL,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source_id),
  UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS bf_categories_user_order_idx ON bf_categories (user_id, sort_order);

-- ---------------------------------------------------------------------------
-- 3. updated_at triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION bf_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bf_touch_profiles ON bf_profiles;
CREATE TRIGGER bf_touch_profiles BEFORE UPDATE ON bf_profiles
  FOR EACH ROW EXECUTE FUNCTION bf_touch_updated_at();

DROP TRIGGER IF EXISTS bf_touch_settings ON bf_settings;
CREATE TRIGGER bf_touch_settings BEFORE UPDATE ON bf_settings
  FOR EACH ROW EXECUTE FUNCTION bf_touch_updated_at();

DROP TRIGGER IF EXISTS bf_touch_transactions ON bf_transactions;
CREATE TRIGGER bf_touch_transactions BEFORE UPDATE ON bf_transactions
  FOR EACH ROW EXECUTE FUNCTION bf_touch_updated_at();

DROP TRIGGER IF EXISTS bf_touch_months ON bf_months;
CREATE TRIGGER bf_touch_months BEFORE UPDATE ON bf_months
  FOR EACH ROW EXECUTE FUNCTION bf_touch_updated_at();

DROP TRIGGER IF EXISTS bf_touch_debts ON bf_debts;
CREATE TRIGGER bf_touch_debts BEFORE UPDATE ON bf_debts
  FOR EACH ROW EXECUTE FUNCTION bf_touch_updated_at();

DROP TRIGGER IF EXISTS bf_touch_goals ON bf_goals;
CREATE TRIGGER bf_touch_goals BEFORE UPDATE ON bf_goals
  FOR EACH ROW EXECUTE FUNCTION bf_touch_updated_at();

DROP TRIGGER IF EXISTS bf_touch_categories ON bf_categories;
CREATE TRIGGER bf_touch_categories BEFORE UPDATE ON bf_categories
  FOR EACH ROW EXECUTE FUNCTION bf_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security — owner only
-- ---------------------------------------------------------------------------
ALTER TABLE bf_categories ENABLE ROW LEVEL SECURITY;

-- Recreate every policy with an explicit authenticated role. This is
-- defence-in-depth: anonymous requests cannot even reach the policy check.
DROP POLICY IF EXISTS own_profiles_select ON bf_profiles;
DROP POLICY IF EXISTS own_profiles_insert ON bf_profiles;
DROP POLICY IF EXISTS own_profiles_update ON bf_profiles;
DROP POLICY IF EXISTS own_profiles_delete ON bf_profiles;
CREATE POLICY own_profiles_select ON bf_profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY own_profiles_insert ON bf_profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY own_profiles_update ON bf_profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY own_profiles_delete ON bf_profiles FOR DELETE TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS own_settings_select ON bf_settings;
DROP POLICY IF EXISTS own_settings_insert ON bf_settings;
DROP POLICY IF EXISTS own_settings_update ON bf_settings;
DROP POLICY IF EXISTS own_settings_delete ON bf_settings;
CREATE POLICY own_settings_select ON bf_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY own_settings_insert ON bf_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_settings_update ON bf_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_settings_delete ON bf_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS own_transactions_select ON bf_transactions;
DROP POLICY IF EXISTS own_transactions_insert ON bf_transactions;
DROP POLICY IF EXISTS own_transactions_update ON bf_transactions;
DROP POLICY IF EXISTS own_transactions_delete ON bf_transactions;
CREATE POLICY own_transactions_select ON bf_transactions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY own_transactions_insert ON bf_transactions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_transactions_update ON bf_transactions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_transactions_delete ON bf_transactions FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS own_months_select ON bf_months;
DROP POLICY IF EXISTS own_months_insert ON bf_months;
DROP POLICY IF EXISTS own_months_update ON bf_months;
DROP POLICY IF EXISTS own_months_delete ON bf_months;
CREATE POLICY own_months_select ON bf_months FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY own_months_insert ON bf_months FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_months_update ON bf_months FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_months_delete ON bf_months FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS own_debts_select ON bf_debts;
DROP POLICY IF EXISTS own_debts_insert ON bf_debts;
DROP POLICY IF EXISTS own_debts_update ON bf_debts;
DROP POLICY IF EXISTS own_debts_delete ON bf_debts;
CREATE POLICY own_debts_select ON bf_debts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY own_debts_insert ON bf_debts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_debts_update ON bf_debts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_debts_delete ON bf_debts FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS own_goals_select ON bf_goals;
DROP POLICY IF EXISTS own_goals_insert ON bf_goals;
DROP POLICY IF EXISTS own_goals_update ON bf_goals;
DROP POLICY IF EXISTS own_goals_delete ON bf_goals;
CREATE POLICY own_goals_select ON bf_goals FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY own_goals_insert ON bf_goals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_goals_update ON bf_goals FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_goals_delete ON bf_goals FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS own_reports_select ON bf_reports;
DROP POLICY IF EXISTS own_reports_insert ON bf_reports;
DROP POLICY IF EXISTS own_reports_update ON bf_reports;
DROP POLICY IF EXISTS own_reports_delete ON bf_reports;
CREATE POLICY own_reports_select ON bf_reports FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY own_reports_insert ON bf_reports FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_reports_update ON bf_reports FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_reports_delete ON bf_reports FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS own_categories_select ON bf_categories;
DROP POLICY IF EXISTS own_categories_insert ON bf_categories;
DROP POLICY IF EXISTS own_categories_update ON bf_categories;
DROP POLICY IF EXISTS own_categories_delete ON bf_categories;
CREATE POLICY own_categories_select ON bf_categories FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY own_categories_insert ON bf_categories FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_categories_update ON bf_categories FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY own_categories_delete ON bf_categories FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Defense in depth: remove anonymous privileges from finance objects only.
-- service_role keeps its privileges and bypasses RLS as documented by Supabase.
REVOKE ALL ON TABLE bf_profiles, bf_settings, bf_transactions, bf_months,
  bf_debts, bf_goals, bf_reports, bf_categories FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE bf_profiles, bf_settings,
  bf_transactions, bf_months, bf_debts, bf_goals, bf_reports, bf_categories
  TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Typed views over the single ledger (RLS inherited via security_invoker)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW bf_income_records WITH (security_invoker = true) AS
SELECT id, user_id, title, amount, category, note, transaction_date AS income_date,
       created_at, updated_at, source_id
FROM bf_transactions
WHERE type = 'income';

CREATE OR REPLACE VIEW bf_expense_records WITH (security_invoker = true) AS
SELECT id, user_id, title, amount, category, note, transaction_date AS expense_date,
       created_at, updated_at, source_id
FROM bf_transactions
WHERE type = 'expense';

CREATE OR REPLACE VIEW bf_debt_repayments WITH (security_invoker = true) AS
SELECT id, user_id, title, amount, note, transaction_date AS payment_date,
       debt_source_id, created_at, updated_at, source_id
FROM bf_transactions
WHERE type = 'debt_payment';

CREATE OR REPLACE VIEW bf_savings_contributions WITH (security_invoker = true) AS
SELECT id, user_id, title, amount, note, transaction_date AS contribution_date,
       goal_source_id, created_at, updated_at, source_id
FROM bf_transactions
WHERE type = 'savings';

REVOKE ALL ON TABLE bf_income_records, bf_expense_records, bf_debt_repayments,
  bf_savings_contributions FROM anon;
GRANT SELECT ON TABLE bf_income_records, bf_expense_records, bf_debt_repayments,
  bf_savings_contributions TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Realtime publication
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  target text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'bf_profiles', 'bf_settings', 'bf_transactions', 'bf_months',
    'bf_debts', 'bf_goals', 'bf_reports', 'bf_categories'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = target
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', target);
    END IF;
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Repair legacy placeholder model ids
-- ---------------------------------------------------------------------------
-- Earlier builds stored invented model names. Point them at a real Gemini
-- model and keep the column default in sync with src/lib/gemini.ts.
ALTER TABLE bf_settings ALTER COLUMN gemini_model SET DEFAULT 'gemini-2.5-flash';
UPDATE bf_settings
SET gemini_model = 'gemini-2.5-flash'
WHERE gemini_model IS NULL
   OR gemini_model NOT LIKE 'gemini-%'
   OR gemini_model LIKE 'gemini-3.8-%'
   OR gemini_model LIKE 'gemini-3.5-%'
   OR gemini_model LIKE 'gemini-4-%';

-- ---------------------------------------------------------------------------
-- 8. Documentation
-- ---------------------------------------------------------------------------
COMMENT ON TABLE bf_transactions IS 'Single financial ledger. type = income | expense | savings | debt_payment. source_id is the stable client id and (user_id, source_id) is unique.';
COMMENT ON COLUMN bf_transactions.debt_source_id IS 'Client source_id of the linked bf_debts row.';
COMMENT ON COLUMN bf_transactions.goal_source_id IS 'Client source_id of the linked bf_goals row.';
COMMENT ON TABLE bf_categories IS 'Owner-scoped expense categories, mirrored from bf_settings.categories for reporting.';
COMMENT ON TABLE bf_profiles IS 'One profile per authenticated user, created automatically on signup.';
COMMENT ON TABLE bf_settings IS 'Per-user settings and preferences. Gemini API keys are never stored here.';
