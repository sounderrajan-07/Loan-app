# FinancePro — Architecture Plan (Phases 1–2 scope)

> Max 2 pages. Companion to `docs/TL-TASK-STATUS.md`. Router/company decisions are `ASSUMED` defaults pending GATE 0 answers (D1=B, D2=react-router-dom, D3 placeholders, D6 simple wordmark).

## 1. Router choice

- **Decision (assumed D2): `react-router-dom`** for public/auth routes. Rationale: real URLs, back/forward, deep links, and per-route `<title>`/lang are the Phase 1 acceptance core; a hand-rolled path router would re-implement matching/guards. Fallback if rejected: tiny custom path matcher in `App.jsx` **only** for public/auth paths (authenticated shell stays state-driven in Phase 1, per prompt §1.1).
- Authenticated app shell keeps existing state-based views in Phase 1 (no migration risk to working screens); router owns: public pages, auth pages, 404, and redirect guards. Reload/back-forward must not break either layer (guard: logged-in → home, logged-out → login with path-only return target, never tokens in URL).

## 2. Route table (Phase 1)

| Path | Screen | Access |
|---|---|---|
| `/` | Redirect by auth state (customer home / staff home / customer login) | public |
| `/customer/login` | Customer login (default front door, B) | public |
| `/staff/login` | Staff login (secondary) | public |
| `/forgot-password` | Only if backend endpoint exists (currently **no**) → otherwise redirect to `/contact` help block; listed BLOCKED-BACKEND | conditional |
| `/privacy` `/terms` `/grievance` `/contact` | Legal/contact skeletons from `src/content/legal/*.js`, marked DRAFT | public |
| `/charges` | Only when charge data exists in settings (currently product fields only, no disclosure surface) — otherwise absent (404 → branded) | conditional |
| `*` | Branded 404 (logo, EN+TA line, customer-login CTA, `company.js` contact) | public |

Phase 2 adds (gated): `/calculator`, `/loans` (products), `/faq`, eligibility. Phase 3+ app routes stay inside the authenticated shell until separately approved.

## 3. Folder layout (additions only)

```
frontend/src/
  pages/public/     Privacy, Terms, Grievance, Contact, NotFound (Phase 1)
  pages/auth/       CustomerLogin, StaffLogin (extracted from AuthScreen modes)
  config/company.js  SINGLE source for company facts; unknown = "[[TODO: <field>]]"
  config/features.js Feature switches (default OFF for anything not backed by API)
  content/legal/*.js Bilingual legal skeletons (EN/TA), clearly DRAFT
  i18n/translations.js  (existing — all new strings EN+TA together)
scripts/check-placeholders.mjs  (repo root scripts/ per prompt; fails prod build on [[TODO in shipped files, warns in dev)
public/             favicon + app icons + logo mark (Phase 1, D6 assumed wordmark)
vercel.json         EXISTS — keep SPA rewrite; verify deep links prod-side at proof gate
```

## 4. Feature-switch mechanism

`src/config/features.js` exports booleans defaulting **false** for: `publicCalculator`, `publicApply`, `otpLogin`, `forgotPassword`, `onlinePayments`, `documentUpload`, `supportTickets`, `chargesPage`. UI gated by switch **and** backend availability check (D4 inventory). Settings-driven override later (Phase 4) only when backend supports it. No dead UI ships visible.

## 5. Title / language handling

- `lang` state persists to `localStorage` (new key, e.g. `fp_lang` — currently absent, verified Phase 0), initialised from storage before first render.
- `<html lang>` already syncs in-session (keep). `<title>` per route × language from a small route-metadata table (EN+TA strings in translations). Meta description EN/TA where platform allows.
- Theme already persists (`fp_theme`, ThemeContext) — reuse, add Auto only if Phase 4 approved.

## 6. Public data reading

Public pages read **only** `company.js` + `features.js` in Phase 1 (no new endpoints). Product/charges data for Phase 2 comes from existing loan-product settings **only if** a public-safe read path is approved; otherwise calculator/products stay BLOCKED-BACKEND with the contract in the gate report. EMI maths single source: authenticated `POST /loans/preview` today (Phase 2 decision: public rate-limited endpoint vs shared tested pure function — never a second untested formula).

## 7. SPA rewrites / hosting

`vercel.json` already rewrites `/api/(.*)` → backend service and `/(.*)` → frontend (verified). Phase 1 keeps it; Vite dev fallback already serves index for all paths (verified 200s). No hosting change needed; verify hard-refresh per public route at GATE 1 on the production build (`vite preview`), not just dev.

## 8. i18n / placeholders discipline

Every new visible string, aria-label, error, empty state, title and meta description ships EN+TA in `translations.js` in the same commit; new Tamil strings logged in `docs/TA-REVIEW.md` as `needs-review` (D7 assumed). `[[TODO` placeholders render visibly in dev only; `check-placeholders.mjs` fails production builds (script must scan built output/shipped sources, wired as `prebuild` prod-only mode per prompt §4.2 — exact wiring decided in Phase 1 task 1.1/1.3).
