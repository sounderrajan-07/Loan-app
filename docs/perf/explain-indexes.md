# EXPLAIN (ANALYZE, BUFFERS) — Index Verification (Run 3 / 4.7)

- **Database:** Local PostgreSQL (`financepro_perf_test`), `--scale=small` (1,000 customers, 3,000 loans, 36,000 `repayment_schedule` rows, 15,000 `payments` across 3 orgs; queries run on `organization_id = 2`).
- **Migration:** `backend/migrations/010_perf_indexes.sql` (`-- NO_TRANSACTION`, `CREATE INDEX CONCURRENTLY IF NOT EXISTS`) + `010_perf_indexes.down.sql` (`DROP INDEX CONCURRENTLY IF EXISTS`).

## Summary Comparison

| Query / Endpoint | Before Plan & Timing | After Plan & Timing | Verdict |
| --- | --- | --- | --- |
| `customers.js` `schedAggRes` (`repayment_schedule` join `loans`) | `Seq Scan on repayment_schedule` (36,000 rows) · `437` buffers · **2.488 ms** | `Index Only Scan using idx_schedule_loan_status` (`Heap Fetches: 0`) · `58` buffers · **0.137 ms** | **18.2× faster** (Kept) |
| `dashboard.js` `weekPaymentsRes` (`payments` 7-day filter) | `Bitmap Index Scan on idx_payments_org_idempotency` (3,898 rows filtered) · `92` buffers · **1.160 ms** | `Bitmap Index Scan on idx_payments_org_status_date` (0 rows filtered) · `89` buffers · **0.446 ms** | **2.6× faster** (Kept) |
| `dashboard.js` `upcomingDueRes` (`repayment_schedule` unpaid) | `Bitmap Index Scan on idx_schedule_org_id` (4,000 rows filtered) · `182` buffers · **2.800 ms** | `Bitmap Index Scan on idx_schedule_org_status_due` (`WHERE status <> 'paid'`, 0 rows filtered) · `151` buffers · **2.007 ms** | **1.4× faster** (Kept) |
| `customers.js` `kycAggRes` (`customer_verifications`) | `Bitmap Index Scan on idx_cust_verif_org_cust` · `3` buffers · **0.039 ms** | *(Already optimal)* | **Skipped** (Not needed) |
