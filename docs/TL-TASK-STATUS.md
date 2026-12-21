# FinancePro — TL Task Status (Audit Implementation)

> Source audit: `docs/tl-audit.md` (copied from `~/Downloads/FinancePro-Loan-App-Audit-UI-Features-Settings.md`, 319 lines, read in full).
> Scope this run: **Phase 0 only** (verify + plan). No feature code changed. Decisions D1–D8 below are `ASSUMED` (defaults) until answered at GATE 0.

## Baseline (measured, Phase 0)

| Item | Measured value |
|---|---|
| Tag | `pre-tl-task` created |
| Frontend build | `npm run build` ✓ 3.47s (Vite); largest chunks: index 1,390 kB (421 kB gzip), receiptFonts 1,272 kB (614 kB gzip) — chunk-size warnings only |
| DB | Local PostgreSQL `financepro` @127.0.0.1 (dev DB, not hosted). No seeding/writes done in Phase 0 (logged-out audit needs none; rule 8) |
| Skills | `impeccable` + `frontend-design` loadable via agent skill system (global install in `~/.config/opencode/skills/`); **not** present project-locally (`.agents/skills/` absent — `npx impeccable install` not run, recorded as deviation) |
| PRODUCT.md / DESIGN.md | PRODUCT.md exists (first 15 lines verified — India-first lending OS, EN/TA parity, audit-every-action principles). DESIGN.md is **deleted in working tree pre-task** (HEAD version verified: primary `#004FCB`, Inter/Noto Sans Tamil, designSystem.css source of truth) — left untouched; regeneration is a Phase 1 decision |
| Working tree at start | Pre-existing uncommitted changes present before Phase 0 (opacity fixes in `designSystem.css` + `ui/{dialog,drawer,sheet,fp-sheet}.jsx`, DESIGN.md/REDESIGN_NOTES.md deletions, untracked `TA-REVIEW.md`) — none made by Phase 0 |

## Reality check (prompt §2 claims vs code, verified)

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| R1 | No routing / deep links, no vercel.json | **WRONG (partly)** | No router library (true — `App.jsx` state views, no `react-router`), **but `vercel.json` exists** (commit `0ab9ae8`) with catch-all SPA rewrite `/(.*) → frontend` + `/api/(.*) → backend`. All probed paths return 200 locally (Vite fallback) and should serve the app in production; they just have no route meaning (same login screen everywhere) |
| R2 | Language persists via `fp_lang` | **WRONG** | No `fp_lang` anywhere; `App.jsx:138` `useState('en')`, only `<html lang>` sync. Browser-verified: Tamil → reload → English; localStorage contains only `fp_theme`. Theme persistence (ThemeContext) works |
| R3 | Placeholder `98400 12345` hard-coded | **CONFIRMED** | `AuthScreen.jsx:169` `placeholder="98400 12345"` (customer tab). Also `WorkspaceSettingsView.jsx:573` org-phone placeholder `+91 98400 00000` |
| R4 | No show-password / forgot / OTP | **CONFIRMED** | `AuthScreen.jsx` password field plain `type="password"` (line 183), no eye toggle, no recovery/OTP UI. Backend: no forgot/reset/OTP routes exist (see backend inventory) |
| R5 | Static English `<title>`, no document.title updates | **CONFIRMED** | Browser-measured title `FinancePro — Enterprise Loan Management` in both EN and TA modes |
| R6 | Generic FP monogram, no favicon/`public/` | **CONFIRMED** | No `public/` dir; login shows `FP` tile (screenshot) |
| R7 | "Contact your administrator" dead end, no contact data | **CONFIRMED** | Line visible on login (screenshot); no company contact config anywhere in frontend |
| R8 | Settings/roles/branches already exist | **CONFIRMED** | `WorkspaceSettingsView.jsx` = 1,293 lines (matches prompt); roles/permissions, approval limits, branches, org profile, staff CRUD all present (verified in prior QA + code) |
| R9 | Customer portal exists | **CONFIRMED** | `CustomerPortalView.jsx` + `customerPortal.js` routes (login, forced change, `/portal/me` own-data) verified working in prior QA |

## Backend capability inventory (read-only check, for D4)

| Capability | Exists? | Evidence |
|---|---|---|
| Staff login / register (disabled) | Yes | `POST /auth/login`; `POST /auth/register` → 403 by design |
| Customer login + forced password change | Yes | `POST /customer-auth/login`, `POST /customer-auth/change-password`, `GET /portal/me` |
| Forgot / reset password | **No** | No routes in `backend/src/routes/auth.js` |
| OTP login | **No** | No OTP routes anywhere |
| Support tickets (customer-facing) | No | Internal `communications` log exists; no ticket system |
| Public (unauthenticated) config endpoint | No | `GET /me/workspace*` is authenticated; no public company/product config API |
| Payment gateway (online pay) | No | Manual payment recording only (`payments.js`); no Razorpay/Stripe/UPI-gateway integration |
| Document upload | No | Collateral is a text note; no upload endpoints |
| Notifications (SMS/WhatsApp/email sending) | No | Communication *log* only; no provider sending |
| Loan products (CRUD, charges fields) | Yes | `loanProducts.js`: processing fee, late penalty %, grace days on product; no public/charges-disclosure surface |
| EMI preview (authenticated) | Yes | `POST /loans/preview` (staff auth, `loans:view`) — not public |

## Findings status (audit §3–6 + tiers)

Status key: `todo` · `in-progress` · `done` · `BLOCKED-BACKEND` · `BLOCKED-BUSINESS` · `DEFERRED`. Phase mapping uses prompt phases (0 verify, 1 trust/entry, 2 public value, 3 borrower core, 4 settings, 5 standout proposal, 6 proof).

| # | Audit item | Verified in code? | Status | Phase | Notes |
|---|---|---|---|---|---|
| P0-1 | No privacy/terms/grievance/contact/lender identity logged out | Yes (no pages, no contact config; routes serve app shell only) | todo | 1 | Pages are skeletons + `company.js` placeholders; legal text BLOCKED-BUSINESS (D3) |
| P0-2 | Admin-first default; customer behind "click here" | Yes (screenshot: Admin & Team Login default) | todo | 1 | Front-door B assumed (D1) |
| P0-3 | No forgot/signup/OTP/help; dead-end admin line | Yes | BLOCKED-BACKEND (recovery/OTP) + todo (help/contact link) | 1 | Contracts in GATE 0 report; no dead UI shipped |
| P0-4 | No show-password / protection UX visible | Yes (code) | todo (show-password) / BLOCKED-BACKEND (OTP/2FA/CAPTCHA) | 1 | Lockout/rate-limit behaviour unmeasured (no credential probing in audit) |
| P0-5 | Real-looking mobile placeholder | Yes (`98400 12345`) | todo | 1 | Replace with fictional translated format |
| P1-6 | No routing/deep links; hosting 404s | **Partly wrong** — vercel.json SPA rewrite exists; no router so paths are meaningless | todo | 1 | D2 decision gates router choice |
| P1-7 | Language doesn't persist; title stays English | Yes (browser-measured) | todo | 1 | `<html lang>` works in-session; persistence + title fix needed |
| P1-8 | No public calculator/eligibility/apply | Yes (absent logged out) | BLOCKED-BACKEND/BUSINESS (calculator endpoint or shared-formula decision; apply = product D1-B deferred) | 2 | Calculator in Phase 2 per prompt |
| P2-a | Empty viewport, no brand story on login | Yes (screenshots) | todo | 1 | Brand panel in redesign |
| P2-b | Generic FP monogram | Yes | todo | 1 | D6 wordmark (assumed simple, flagged) |
| P2-c | Lang pill doesn't show active language | Yes (screenshot: single `EN / தமிழ்` button; topbar segmented exists post-login) | todo | 1 | Segmented control with selected state |
| P2-d | Icon-only theme control | Yes (moon icon, has aria-label) | todo | 1 | Add visible label/tooltip |
| P2-e | Low-contrast helper/placeholder text | Unmeasured (not contrast-tested in Phase 0) | todo | 1 (measure) | Must measure ≥4.5:1 in Phase 1 gate |
| P2-f | Pill button vs rounded inputs inconsistency | Yes (screenshot) | todo | 1 | One radius language |
| P2-g | "click here" weak link text | Yes | todo | 1 | "Customer login" / "Staff login" |
| P2-h | Native validation bubbles | Yes (required attrs, no `noValidate`/inline pattern in AuthScreen) | todo | 1 | Inline localized errors |
| P2-i | No loading state observable | Unmeasured (not triggered) | todo | 1 (measure) | Loading state in redesign |
| 4.2 | Login redesign (split, tabs, URLs, trust panel, logo, radius) | Missing | todo | 1 | Front door B assumed |
| 4.3 | Public pages (home/products/calculator/eligibility/FAQ/contact/legal/charges) | Missing (except authenticated calculator in staff EMI view) | todo / BLOCKED-BUSINESS (values) | 1–2 | Charges page only when data exists |
| 4.4 | Customer dashboard redesign (next-EMI card etc.) | Portal exists, not in proposed form | todo | 3 | Proposal only until Phase 3 gate |
| 4.5 | Staff UI proposals (collections centre, Customer 360, approval inbox) | Partially exists (dashboard collections, customer 360 modal, reports) | todo | 3–4 | Audit existing first per prompt |
| 4.6 | Design-system formalisation | Tokens exist in designSystem.css; DESIGN.md deleted in WT | todo | 1 | Regenerate via impeccable `document` if approved |
| T1-1 | Public EMI calculator | Authenticated preview only | BLOCKED-BACKEND or shared-formula (D-decision) | 2 | Must match backend maths |
| T1-2 | Eligibility pre-check | Absent | BLOCKED-BUSINESS (rules) | 2 | No invented rules |
| T1-3 | OTP login | Absent | BLOCKED-BACKEND | 2+ | Provider D5 = none assumed |
| T1-4 | Forgot-password | Absent | BLOCKED-BACKEND | 1–2 | Contract in gate report |
| T1-5 | Pay EMI online | Absent (manual recording only) | BLOCKED-BACKEND/BUSINESS | 3 | Gateway D5 |
| T1-6 | Schedule/statement/receipts | Receipts PDF exists; statement PDF absence unverified | todo (verify) | 3 | Portal payments exist |
| T1-7 | Application tracker | Partial (loan pipeline stages exist staff-side) | todo | 3 | Customer-facing tracker missing |
| T1-8 | Document checklist/upload | Absent | BLOCKED-BACKEND | 3 | |
| T1-9 | EMI reminders | Absent (promise-to-pay exists staff-side) | BLOCKED-BACKEND | 3 | |
| T1-10 | In-app support/tickets/grievance | Absent | BLOCKED-BACKEND/BUSINESS | 3 | Contact page (Phase 1) is static info only |
| T2 | Tier 2 standouts (clarity card, simulator, charges table, streak, promise-to-pay, voice, nominee, referral, locator, PWA) | Mostly absent (promise-to-pay partial in CommHub) | DEFERRED | 5 (proposal only) | Proposal doc only, per prompt |
| T3 | Tier 3 staff power (collections queue, reminder automation, maker-checker, risk flags, reconciling reports, audit trail) | Reports/audit exist; queue/automation/maker-checker partial-absent | todo / DEFERRED | 3–5 | Map in Phase 4 |
| 6.1 | Customer settings (lang/theme/text-size/notifications/profile/security/payment/docs/support) | Lang/theme exist (theme persists, lang doesn't); rest absent | todo (frontend-only subset) / BLOCKED-BACKEND (persisted prefs) | 4 | |
| 6.2 | Staff settings (RBAC, branches, approval limits, follow-ups, personal) | **Mostly exists** (roles/permissions, approval limits, branches in WorkspaceSettingsView) | todo (gap-map) | 4 | |
| 6.3 | Company/super-admin settings (profile, products, charges engine, gateway, templates, KYC rules, legal editor, security policy, data, feature switches) | Org profile + products + roles exist; gateway/templates/legal-editor/feature-switches/security-policy absent | todo / BLOCKED-BACKEND | 4 | |

**Counts:** done 0 · in-progress 0 · todo 13 · BLOCKED-BACKEND involved 8 · BLOCKED-BUSINESS involved 5 · DEFERRED (Tier 2/3 proposals) 2 groups. (Groups overlap; see table.)

## Local re-audit measurements (logged out, dev servers, 2026-12-21)

| Measure | Result |
|---|---|
| Routes `/ /dashboard /admin /apply /login /signup /forgot-password /privacy /terms /contact /calculator /loans /customer/login /staff/login` | All HTTP 200 (Vite dev fallback serves app shell; every path renders the same login — no route meaning). Production behaviour relies on existing `vercel.json` SPA rewrite |
| Title (EN + TA) | `FinancePro — Enterprise Loan Management` in both (static, untranslated) |
| `<html lang>` | `en` default, `ta` after Tamil toggle ✓ |
| Language persistence | **FAIL** — Tamil → reload → English; localStorage has only `fp_theme` |
| Theme | Dark toggle applies (`bodyBg rgb(9,9,11)`), persists via `fp_theme` |
| Horizontal overflow | None at 360 / 1440 EN (scrollWidth == innerWidth), none Tamil @360, none dark @1440 |
| Staff placeholders | `you@company.in`, `Enter password`; customer placeholder `98400 12345` (code) |
| H1 | Single "Admin & Team Login" h1 visible in screenshots @360/1440 |
| Screenshots | `qa/tl/phase0/shots/tl0-login-{360,390,768,1440}__light-en.png` (viewed 360: admin-first, FP tile, pill button, "click here", dead-end line all confirmed). Tamil + dark screenshots: **unmeasured** (screenshot tool font-load timeouts ×3; Tamil/dark verified via DOM instead) |
| Axe / contrast / touch targets / console errors | **unmeasured** (Phase 1 gate measurements, per prompt §6) |

## Decisions

D1–D8 unanswered at Phase 0 start → all `ASSUMED` defaults (see GATE 0 message). Tamil strings: none added in Phase 0; `docs/TA-REVIEW.md` to be created in Phase 1.

## Update — Phases 1–3 implemented (2026-12-21, decisions D1=A, D2=tiny router, D3=TODO, D6=upload later/interim wordmark, D7=repo TA-REVIEW.md, D8=full)

| Audit item | New status | Evidence |
|---|---|---|
| P0-1 legal/contact/trust | done (skeletons) / BLOCKED-BUSINESS (legal text + company facts in `company.js` TODOs) | `/privacy /terms /grievance /contact` + footer; strict placeholder gate fails prod as designed |
| P0-2 admin-first default | done | `/` = public home (A); customer login default tab |
| P0-3 recovery/help | BLOCKED-BACKEND (forgot/OTP — no endpoints; contracts in PROOF-REPORT context) · help link done | `/contact` trust layer |
| P0-4 show-password | done | toggle verified in browser |
| P0-5 placeholder | done | fictional translated placeholder; no `98400` in AuthScreen |
| P1-6 routing | done (tiny router + existing vercel rewrite) | hard-refresh all public routes measured |
| P1-7 lang persistence + titles | done | `fp_lang` persist + per-route localized titles measured |
| P1-8 public core flow | done for calculator (Phase 2) · eligibility/apply BLOCKED-BUSINESS/BACKEND | calculator 3/3 vs backend |
| P2 items | done except contrast (unmeasured) | see PROOF-REPORT |
| 4.2 login redesign | done | customer-default, split brand panel, segmented lang, inline errors, loading state kept |
| 4.3 public pages | done: home, products (skeleton, no invented numbers), FAQ, contact; charges page BLOCKED (no data surface) | FEATURES gates |
| 4.4 customer dashboard | done (minimal): Next EMI card + formatted due dates on existing portal | build-verified; live visual unmeasured (demo temp-password preserved) |
| 4.5 staff UI | existing screens retained (no change this run) | — |
| 4.6 design system | tokens unchanged; DESIGN.md regeneration pending decision (deleted pre-task in WT) | — |
| T1-1 calculator | done (shared maths, tested vs backend) | `scripts/check-emi.mjs` PASS 3/3 |
| T1-3/T1-4 OTP/forgot | BLOCKED-BACKEND | needs endpoint contracts (D5: Razorpay recommended for payments when approved; OTP provider pricing unverified) |
| T1-5/T1-8/T1-9/T1-10 | BLOCKED-BACKEND/BUSINESS | no gateway/uploads/reminders/tickets |
| T2/T3 | DEFERRED | `docs/PHASE5-PROPOSAL.md` |
| 6.1/6.2/6.3 settings | existing settings retained; frontend lang/theme persistence done; deeper settings BLOCKED/deferred to Phase 4 mapping | — |

New Tamil strings: see TA-REVIEW.md §5.9 (all `draft`). Screenshots: `qa/tl/phase0/shots/`, phase1 shots in `.playwright-mcp/tl1-*.png`.
