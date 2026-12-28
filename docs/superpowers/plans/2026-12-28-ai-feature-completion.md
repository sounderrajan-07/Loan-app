# FinancePro AI Feature — Hardening, Completion & QA Plan

**Date:** 2026-12-28  
**Branch:** `ROMAABI`  
**Spec:** [financepro_ai_master_specification.md](../../../financepro_ai_master_specification.md)

## Goal
Harden, test, wire the remaining Feature 15 (`support-triage`), visually verify on desktop and mobile, sync the spec doc to the PostgreSQL implementation, and commit all untracked AI files cleanly on `ROMAABI` (no push without explicit approval).

## Global Constraints
- AI never performs financial math or writes directly to the database (`loanMath.js` and `payments.js` remain untouched).
- Strict tenant (`organization_id`), customer (`customer_id`), and role isolation; never trust client-supplied identity fields.
- Zero raw `<think>...</think>` or markdown artifacts in UI text.
- Zero `nvapi-` secrets in `frontend/` or git diffs.
- Solid opaque surfaces for all AI drawers/modals/popovers; zero bleed-through.
- Never run destructive DB or git ops; no remote push without explicit user approval.

## Database & Schema (Phase 2)
- Keep [012_ai_usage_logs.sql](../../../backend/migrations/012_ai_usage_logs.sql) and [012_ai_usage_logs.down.sql](../../../backend/migrations/012_ai_usage_logs.down.sql) as dev-only migration with rollback.
- Mirror `ai_usage_logs` table + indexes in `backend/src/db/schema.sql` for parity on fresh/in-memory DB init.
- Verify migration up/down/index definitions and `EXPLAIN` plan (if Postgres available; note when running on `pg-mem`).

## API Contract & Hardening (Phase 2)
- Export/reuse `JWT_SECRET` (with production guard) from `backend/src/middleware/auth.js` inside `backend/src/routes/aiRoutes.js`.
- Enforce operational role allow-list on staff AI routes that mutate/draft/parse (`POST /reminder-draft`, `POST /voice-parse`, `POST /ocr-extract`) and exclude `auditor` from `loan_requests` summary stats in `aiContextBuilder.js` (matching `staffLoanRequests.js`).
- Bound `briefingCache` (max entries + expired-entry eviction) in `aiRoutes.js`.
- Fix silent SQL error swallowing in `aiAuditHelpers.js` (`detectOrgAnomalies`) and `aiContextBuilder.js` (`buildStaffSummaryContext`) so `created_at::date - payment_date::date` works cleanly in both PostgreSQL and `pg-mem` (or computes date lag in JS safely when needed) while logging unexpected errors instead of silently returning empty arrays.
- Verify all 14 `/api/ai/*` endpoints return standard `{ ok, ... }` / `{ ok: false, code, message }` payloads.

## Frontend UI & Feature 15 (Phase 3)
- Build compact `frontend/src/components/ai/SupportTriageCard.jsx` wired to `aiApi.supportTriage` with loading, empty, error, and success states across desktop and mobile.
- Handle both `type: 'faq'` (instant plain-text answer) and `type: 'ticket'` (structured read-only ticket draft preview with Copy button and guidance to share with lender branch).
- Mount on the Contact page (`frontend/src/pages/public/PublicPages.jsx`) in EN & Tamil, matching `ai-theme.css` solid opaque surface tokens.

## Security & Polish (Phase 4)
- Verify authn/authz, RBAC, tenant isolation (Org A vs Org B), customer hard wall, and `nvapi-` secret scan.
- Run `semgrep --metrics=off` on changed/untracked AI files (`codeql` unavailable — skipped).
- Audit `SupportTriageCard` and AI components for WCAG 2.2 AA contrast, focus, ARIA labels, keyboard Escape, and zero overlay bleed-through.

## Verification & QA (Phase 5)
- Expand `backend/test/ai_routes_security.test.js` to cover:
  - Cross-tenant Org A vs Org B isolation (`/nl-search`, `/daily-briefing`, `/risk-score`, `/reminder-draft`, `/audit-anomalies`)
  - `auditor` RBAC restriction on operational endpoints + `loan_requests` visibility
  - `ai_usage_logs` persistence on success/failure
  - `briefingCache` isolation & bounded eviction
  - Backdated payment detection in `detectOrgAnomalies` (without silent swallowing)
  - `POST /api/ai/support-triage` validation & 503 degradation
- Run full backend test suite (`npm test`), frontend build (`npm run build`), and `backend/scripts/test_ai_roles.mjs` if `NVIDIA_API_KEY` is configured.
- Run live desktop & mobile (`375×812`) browser checks for console/network/layout errors, Light/Dark opaque panels, and FAB clearance.

## Review, Spec Sync & Commits (Phase 6)
- Sync `financepro_ai_master_specification.md` to actual PostgreSQL schema, `ai_usage_logs`, and tuned model parameters.
- Perform multi-axis review of final diff and prepare clean conventional commits on `ROMAABI` (no push without explicit approval).
