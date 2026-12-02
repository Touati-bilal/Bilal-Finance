-- ---------------------------------------------------------------------------
-- Bilal Finance — automatic debt completion
-- ---------------------------------------------------------------------------
-- A debt is completed when the sum of its own confirmed debt_payment
-- transactions reaches its original amount. Completion is derived from the
-- ledger on every write, and this migration stores the resulting date so the
-- status survives refreshes and syncs across devices.
--
-- Safe to run more than once.
-- ---------------------------------------------------------------------------

ALTER TABLE bf_debts ADD COLUMN IF NOT EXISTS completed_at date;

COMMENT ON COLUMN bf_debts.completed_at IS
  'Date the cumulative confirmed payments for this debt reached initial_amount. NULL while the debt is active.';

-- Reconcile every existing debt with its own payment history. The window
-- function walks payments chronologically per (user, debt), and the first row
-- whose running total reaches the original amount is the completion date.
WITH payments AS (
  SELECT
    t.user_id,
    t.debt_source_id AS source_id,
    t.transaction_date,
    t.created_at,
    t.id,
    SUM(t.amount) OVER (
      PARTITION BY t.user_id, t.debt_source_id
      ORDER BY t.transaction_date, t.created_at, t.id
      ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS cumulative
  FROM bf_transactions t
  WHERE t.type = 'debt_payment'
    AND t.debt_source_id IS NOT NULL
),
completion AS (
  SELECT DISTINCT ON (p.user_id, p.source_id)
    p.user_id,
    p.source_id,
    p.transaction_date
  FROM payments p
  JOIN bf_debts d
    ON d.user_id = p.user_id
   AND d.source_id = p.source_id
  WHERE d.initial_amount > 0
    AND p.cumulative >= d.initial_amount
  ORDER BY p.user_id, p.source_id, p.transaction_date, p.created_at, p.id
)
UPDATE bf_debts d
SET status = 'completed',
    completed_at = c.transaction_date
FROM completion c
WHERE d.user_id = c.user_id
  AND d.source_id = c.source_id
  AND (d.status <> 'completed' OR d.completed_at IS DISTINCT FROM c.transaction_date);

-- A completed debt whose corrected balance is positive again (a payment was
-- edited or deleted, or the original amount was raised) returns to Active.
UPDATE bf_debts d
SET status = 'active',
    completed_at = NULL
WHERE d.status = 'completed'
  AND (
    d.initial_amount <= 0
    OR NOT EXISTS (
      SELECT 1
      FROM bf_transactions t
      WHERE t.user_id = d.user_id
        AND t.type = 'debt_payment'
        AND t.debt_source_id = d.source_id
      GROUP BY t.user_id, t.debt_source_id
      HAVING SUM(t.amount) >= d.initial_amount
    )
  );

NOTIFY pgrst, 'reload schema';
