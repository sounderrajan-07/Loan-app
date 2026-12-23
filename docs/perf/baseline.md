# Performance Baseline (Run 1 — Backend Core)

- **Environment:** `DB_MODE=memory` (`pg-mem`), Node.js `v22+`, `PERF_LOG=1`
- **Commit:** `perf-start` (`94eb147`)
- **Note:** On `pg-mem` there is 0ms network RTT, so absolute millisecond numbers are local CPU/engine time only; **query counts** and **sequential round-trips** directly determine real-world latency over remote Neon PostgreSQL (~40–100ms RTT per sequential query).

## Cold Start (`initDatabase`)

| Phase | Duration (`pg-mem`) | Notes |
| --- | --- | --- |
| `db.schema` | 28.7 ms | Full `schema.sql` DDL runs unconditionally |
| `db.migrations` | 120.1 ms | Checks `information_schema`, reads `schema_migrations`, runs 9 migration files |
| `db.permSeed` | 14.7 ms | Runs 5 sequential `INSERT ... ON CONFLICT DO NOTHING` queries |
| **Total `db.coldStart`** | **196.3 – 237.5 ms** | Runs all DDL/seeds on every fresh boot |

## Endpoint Metrics (30 requests each, `business_owner`)

| Endpoint | Queries / Req | Auth Queries | Route Queries | p50 (ms) | p95 (ms) |
| --- | --- | --- | --- | --- | --- |
| `GET /api/me/workspace` | 4 | 3 | 1 | 3.20 | 6.66 |
| `GET /api/dashboard/summary` | 9 | 3 | 6 (sequential) | 11.30 | 14.23 |
| `GET /api/loans` | 4 | 3 | 1 | 3.63 | 7.71 |
| `GET /api/customers` | 4 | 3 | 1 | 5.73 | 7.37 |
| `GET /api/payments` | 4 | 3 | 1 | 3.53 | 5.50 |

*(Note: `super_admin` with `X-Organization-Id` executes 3 additional sequential queries in `authenticateToken` for `organizations`, `support_access_sessions`, and `branches`, totaling **6 auth queries** per request.)*
