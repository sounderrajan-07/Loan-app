-- NO_TRANSACTION
-- PG_ONLY_START
-- Drop any leftover INVALID concurrent indexes from an interrupted run before creating.
DO $$
DECLARE idx_name text;
BEGIN
  FOR idx_name IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_index i ON i.indexrelid = c.oid
    WHERE c.relname IN (
      'idx_schedule_org_status_due',
      'idx_schedule_loan_status',
      'idx_payments_org_status_date'
    )
      AND NOT i.indisvalid
  LOOP
    EXECUTE 'DROP INDEX CONCURRENTLY IF EXISTS ' || quote_ident(idx_name);
  END LOOP;
END $$;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_schedule_org_status_due
  ON repayment_schedule (organization_id, status, due_date)
  WHERE status <> 'paid';

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_schedule_loan_status
  ON repayment_schedule (loan_id, status);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_org_status_date
  ON payments (organization_id, status, payment_date DESC);
-- PG_ONLY_END
SELECT 1;
