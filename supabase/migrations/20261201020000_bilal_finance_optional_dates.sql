-- ---------------------------------------------------------------------------
-- Bilal Finance — optional dates
-- ---------------------------------------------------------------------------
-- Savings goals and debts can be created without a target / expected-end date.
-- The app stores those as empty strings, which Postgres `date` columns reject,
-- so the column must be nullable and the client now writes NULL for them.
-- Safe to run more than once.
-- ---------------------------------------------------------------------------

ALTER TABLE bf_debts ALTER COLUMN start_date DROP NOT NULL;
ALTER TABLE bf_debts ALTER COLUMN expected_end_date DROP NOT NULL;
ALTER TABLE bf_goals ALTER COLUMN creation_date DROP NOT NULL;
ALTER TABLE bf_goals ALTER COLUMN target_date DROP NOT NULL;

-- Blank strings written by an earlier build would already have failed, but
-- normalise any value that is not a real date so reads never throw.
UPDATE bf_debts SET start_date = NULL WHERE start_date::text = '';
UPDATE bf_debts SET expected_end_date = NULL WHERE expected_end_date::text = '';
UPDATE bf_goals SET creation_date = NULL WHERE creation_date::text = '';
UPDATE bf_goals SET target_date = NULL WHERE target_date::text = '';

NOTIFY pgrst, 'reload schema';
