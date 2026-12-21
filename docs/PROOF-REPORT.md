# FinancePro — Proof Report (Phases 0–3 implemented, 2026-12-21)

> Measured locally against dev servers (backend :5000, frontend :5173) + production build. Deployed URL not re-tested this run. **Unmeasured items are stated plainly below — not launch-ready claims.**

## Measured results

| Check | Result | Evidence |
|---|---|---|
| Build | ✓ `npm run build` passes (3.4–3.6s); largest chunk index 1,390 kB (421 kB gzip), receiptFonts 1,272 kB (614 kB gzip) | build output this run |
| Public routes hard-refresh (no hosting 404 locally) | ✓ `/ /customer/login /staff/login /privacy /terms /grievance /contact /calculator /faq /loans` each render correct page + localized `<title>` | browser navigate loop this run; `vercel.json` SPA rewrite already present |
| Unknown route | ✓ Branded 404 (title + page) | `/nonexistent-page` in route loop |
| Language persistence | ✓ Tamil → reload → Tamil (`fp_lang=ta`), `<html lang=ta>`, Tamil title; EN likewise | browser evaluate this run |
| Theme persistence | ✓ `fp_theme` (pre-existing); dark body `rgb(9,9,11)` measured | DOM this run |
| Horizontal overflow | None measured at 360/390/768/1440 (light EN login), 360 TA, 1440 dark | DOM measurements this run |
| Placeholders | Staff email `you@company.in`; customer placeholder now fictional translated text; **no `98400` in AuthScreen** (one remains in WorkspaceSettings org-phone field, staff-only) | grep + screenshots |
| Show-password | ✓ toggles `password`→`text`, labelled EN/TA | browser this run |
| Inline validation | ✓ empty customer submit → localized inline errors + `aria-invalid`, no native bubble (`noValidate`) | browser this run |
| Calculator maths | ✓ **3/3 exact vs backend** (`scripts/check-emi.mjs`: reducing 18%×12 ₹27,504/₹30,047.96; flat 12%×12 ₹28,000/₹36,000; 2% monthly×24 ₹15,861.33/₹80,671.88); UI shows ₹27,504 / ₹30,048 / ₹3,30,048 for set 1 | script + calculator UI this run |
| Staff login + legacy deep link | ✓ super-admin login → platform dashboard; tenant owner hard-refresh `/loans` → Loans tab (after fixing default-landing overwrite) | browser this run |
| i18n parity | ✓ en=847 ta=847 (`scripts/check-ta-review.mjs`); 209 draft rows in TA-REVIEW.md, 0 approved | script output this run |
| Placeholder guard | Dev: warns (34 TODO hits incl. comments), exit 0. **Strict/production: exit 1** as designed while company/legal TODOs remain | script runs this run |
| Screenshots | `qa/tl/phase0/shots/` (login 360/390/768/1440) + phase1 shots in `.playwright-mcp/tl1-*.png` (home 1440, customer login 360, calculator 390, 404 360 captured) | viewed 360 login + home/modal shots |

## Not tested / not launch-ready

- **Axe, contrast ratios, systematic touch-target and focus-ring audits: unmeasured** (Phase 1 gate items — measured values required before calling Phase 1 fully done).
- Dark-mode and Tamil screenshots: screenshot tool timed out on font loading (×3); verified via DOM instead. Re-capture in proof gate.
- Customer portal Next-EMI card: built + production build passes; **live visual verification not done** (demo portal temp password would be consumed/changed by a live login — avoided mutating demo seed).
- Deployed Vercel URL: not re-tested this run (local dev + existing `vercel.json` rewrite inspected only).
- Lighthouse: not run.
- Blocked features remain blocked (forgot-password/OTP/pay-online/uploads/tickets — no backend; charges/eligibility values — business input; legal text — company input). No dead UI shipped for them.

## Verdict

Phase 1 (trust/entry) + Phase 2 calculator + minimal Phase 3 portal enhancement are implemented and measured as above. **Not launch-ready** until: company/legal TODOs filled (production placeholder gate), axe/contrast/touch measurements pass, portal visual check done, and deployed-URL proof run (Phase 6).
