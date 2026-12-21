# FinancePro — Loop 1 Defects Log

- **Database:** `financepro_ui_qa` (isolated local PostgreSQL — Neon `neondb` and `backend/.env` untouched)
- **Total Playwright captures:** `72` (`6` viewports: `1920×1080`, `1440×900`, `1024×768`, `768×1024`, `390×844`, `320×640`; modes: `light`, `dark`, `ta-light`; all `7` roles)
- **Console errors/warnings:** `0` / `0` | **Failed requests:** `0`
- **Build baseline:** `3.15s`, `index-tajkn4Rs.js` `1,390.43 kB`, `receiptFonts-Tc-lizn5.js` `1,271.68 kB`, `index-CT8rrP5c.css` `125.59 kB`

## Root-Cause Table

| RC | Root Cause | Defects Explained | Where |
| --- | --- | --- | --- |
| RC-1 | Missing `<label>` / `aria-label` on Role Approval Limit inputs | 4 critical axe nodes | `WorkspaceSettingsView.jsx` |
| RC-2 | Missing `aria-label` on `Progress` components in Customer cards | 40 serious axe nodes | `CustomersView.jsx` / `ui/progress.jsx` |
| RC-3 | `.badge-paid` color-contrast below 4.5:1 | 5 serious axe nodes | `designSystem.css` / `CustomersView.jsx` |
| RC-4 | Authenticated shell topbar title is not `<h1>` | 22 screen states (10 axe nodes) | `App.jsx` |
| RC-5 | Auth screen missing `<main>` landmark | 2 axe screens (16 moderate nodes) | `AuthScreen.jsx` |
| RC-6 | Unbounded long no-space names (`min-width: auto` / missing `truncate` + `title`) | 8 clipped-text captures (1920/1440/1024/390/320) | `CustomersView.jsx`, `LoansView.jsx` |
| RC-7 | Topbar controls & mobile `Manage Workspace` action < 44×44 at `<= 480px` | 10 mobile captures | `App.jsx`, `OrganizationsView.jsx`, `designSystem.css` |
| RC-8 | Dropdown glass surface too translucent (profile/notifications bleed dashboard text) | 2 overlays | `ui/dropdown-menu.jsx` / `designSystem.css` |
| RC-9 | Raw `String(x).slice(0,10)` & UTC `new Date().toISOString().slice(0,10)` dates | 29 code sites across 10 views | Shared `formatDate` / `todayLocalISO` |
| RC-10 | Uncommitted `icons.jsx` dual-SVG pattern + 13 `!important` CSS rules + cramped `+` icon gap | Plus icon crowding across primary buttons & `svgW: 0` measurement | `icons.jsx`, `designSystem.css` |
| RC-11 | Calculator preview fetch swallows errors & lacks `AbortController` / race guard | 1 interactive flow bug | `CalculatorView.jsx` |
| RC-12 | Dead `[data-theme="dark"]` selector instead of `.dark` | 1 dark-mode hover bug | `designSystem.css:1562` |
| RC-13 | Leftover English label `NEFT / IMPS` in Tamil mode | 1 i18n gap | `translations.js` / `PaymentsView.jsx` |
| RC-14 | Missing city shows orphaned map-pin icon on Customer card | 1 data-presentation bug | `CustomersView.jsx` |
| RC-15 | Super Admin sidebar subtitle wraps onto 4 lines inside header band | 1 layout/spacing defect | `App.jsx` / `designSystem.css` |
| RC-16 | Command palette focus ring & bottom row clipping | 1 overlay polish defect | `CommandPalette.jsx` / `ui/command.jsx` |

## Defect Table

| ID | screen | role | viewport | mode | element/selector | observed | expected | severity | tag | evidence | root cause | status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D-01 | settings | business_owner | 1440×900 | light, dark | `input[value="500000.00"]` (Role Approval Limits) | `label` axe critical (4 nodes) | Every form input has associated `<label>` or `aria-label` | P0 | APP-BUG | `measure.json` axe | RC-1 | open |
| D-02 | customers | business_owner | 1440×900 | light | `.h-1.w-full.overflow-x-hidden[role="progressbar"]` | `aria-progressbar-name` axe serious (40 nodes) | Every progressbar has localized `aria-label` | P1 | APP-BUG | `measure.json` axe | RC-2 | open |
| D-03 | customers | business_owner | 1440×900 | light | `.badge-paid.group\/badge.h-5` | `color-contrast` axe serious (5 nodes) | Contrast >= 4.5:1 on composited background | P1 | APP-BUG | `measure.json` axe | RC-3 | open |
| D-04 | all auth screens (11 views) | all staff roles | all | all | topbar page title | `h1Count = 0`; `page-has-heading-one` axe (10 nodes) | Exactly one visible `<h1>` per screen | P1 | APP-BUG | `measure.json` + contact sheets | RC-4 | open |
| D-05 | auth-staff | anon | 1440×900 | light, dark | `html` / `.card` | `landmark-one-main` (2), `region` (14) moderate axe | Wrap auth card in `<main>` landmark | P2 | APP-BUG | `measure.json` axe | RC-5 | open |
| D-06 | customers | business_owner | 1920/1440/1024/390/320 | light, dark, ta | `.text-lg.font-semibold` (`KrishnamurthySubramanianVenkatramanPillai`) | `sw: 355`, `cw: 141–317`, `hasEllipsis: false`, `hasTitle: false` | Truncate with ellipsis + `title` or safe wrapping (`break-words`) | P1 | APP-BUG | `measure.json` + `contact-desktop.png` | RC-6 | open |
| D-07 | customers | business_owner | 320×640 | light | `.text-lg.font-semibold` (`Venkateshwaran Thiruvengadamoorthy Ramachandran`) | `sw: 173`, `cw: 141`, no ellipsis/title | Truncate/wrap cleanly inside card | P1 | APP-BUG | `measure.json` | RC-6 | open |
| D-08 | customers | business_owner | 390×844 | light | Customer card city row (when `city` is `null`) | Orphaned pin icon with blank label | Hide pin icon or show `—` | P2 | APP-BUG | `contact-mobile.png` | RC-14 | open |
| D-09 | dashboard/customers/loans/payments/orgs | business_owner, super_admin | 390×844, 320×640 | light | `.topbar-control` (Notifications, EN, த, Avatar) | `36×36`, `32×28`, `32×28`, `36×36` | Touch targets >= 44×44 at `<= 480px` | P1 | APP-BUG | `measure.json` | RC-7 | open |
| D-10 | organizations | super_admin | 390×844 | light | `Manage Workspace` button | `w: 34, h: 44` squished icon button | >= 44×44 hit area | P1 | APP-BUG | `measure.json` + `contact-mobile.png` | RC-7 | open |
| D-11 | organizations | super_admin | 390×844 | light | Card header (`Platform Organizations (5)`) | Icon detached at far left, title centered | Left-aligned icon + title row with token gap | P2 | APP-BUG | `contact-mobile.png` | RC-7 | open |
| D-12 | overlay-profile | business_owner | 1440×900 | light | Profile dropdown menu | Translucent background lets dashboard text bleed clearly through menu items | Opaque `--bg-card` or high-opacity frosted backdrop | P1 | APP-BUG | `contact-tamil-overlays.png` | RC-8 | open |
| D-13 | overlay-notifications | business_owner | 1440×900 | light | Notifications dropdown menu | Translucent background bleeds underlying text | Opaque `--bg-card` or high-opacity frosted backdrop | P1 | APP-BUG | `contact-tamil-overlays.png` | RC-8 | open |
| D-14 | overlay-cmdk | business_owner | 1440×900 | light | Command palette input & list | Harsh blue rectangular outline on search input; bottom row (`Reports`) clipped | Clean rounded focus ring inside modal, scrollable list | P1 | APP-BUG | `contact-tamil-overlays.png` | RC-16 | open |
| D-15 | payments | business_owner | 1440×900 | ta-light | Mode segmented tabs | Leftover English `NEFT / IMPS` in Tamil mode | Localized Tamil payment mode label | P2 | APP-BUG | `measure.json` + `contact-tamil-overlays.png` | RC-13 | open |
| D-16 | payments | business_owner | 1440×900 | light, dark | Desktop table right columns | `Total Paid` & `Actions` sit past visible container edge (scroll required, no cue) | Sticky/visible Actions column or tighter numeric column widths | P1 | APP-BUG | `contact-desktop.png` | RC-6 | open |
| D-17 | loans | business_owner | 390×844 | light | First loan card | Blue border/focus outline shown on initial load; no-space name wraps mid-word | No stray focus border on initial load; clean wrapping | P2 | APP-BUG | `contact-mobile.png` | RC-6 | open |
| D-18 | dashboard, customers, loans, cashbook | business_owner | 1440×900 | light, ta-light | Primary buttons (`+ Add Customer`, `+ Create New Loan`, `+ Record Payment`, `+ Submit Handover`) | Uncommitted dual-SVG FA rendering puts hidden SVG first (`svgW: 0`) and tight visual spacing next to label | Clean single icon with fixed box & >= 8px gap | P1 | APP-BUG | `measure.json` + `contact-desktop.png` | RC-10 | open |
| D-19 | 10 views | all | all | all | Date formatting (`slice(0, 10)`) & UTC default (`toISOString().slice(0, 10)`) | 29 sites using raw ISO slice or UTC date (yesterday in IST 00:00–05:30) | Shared `formatDate` (`dd/mm/yyyy`) and local IST `todayISO()` | P1 | APP-BUG | grep audit | RC-9 | open |
| D-20 | calculator | business_owner | 1440×900 | light | `POST /loans/preview` effect | Swallows errors silently (`.catch(() => {})`) and lacks `AbortController` / race guard | Abort stale calls, clear stale result, show inline error + Retry (EN+TA) | P1 | APP-BUG | `CalculatorView.jsx:25-35` | RC-11 | open |
| D-21 | global (dark) | all | all | dark | `.action-icon-btn--amber:hover` | Uses dead `[data-theme="dark"]` selector instead of `.dark` | Switch selector to `.dark` | P2 | APP-BUG | `designSystem.css:1562` | RC-12 | open |
| D-22 | platform-dashboard | super_admin | 1440×900 | light | Sidebar brand subtitle | `Platform Console • Atriowings Technologies` wraps tightly onto 4 lines | Clean truncation or compact 2-line subtitle | P2 | APP-BUG | `contact-dark-admin.png` | RC-15 | open |
| D-23 | global (CSS) | all | all | all | `designSystem.css` uncommitted diff | 13 new `!important` rules added for `.fa-icon-regular` / `.fa-icon-outline-sim` | Refactor without `!important` | P2 | APP-BUG | `git diff designSystem.css` | RC-10 | open |
| D-24 | overlay-more-sheet | business_owner | 390×844 | light | `h2` (`More`) sr-only | Reported as `sw: 33, cw: 1` (intentional `sr-only`, harmless) | Exclude `sr-only` in sweep or ignore | P2 | DATA-ARTIFACT | `measure.json` | — | won't fix |
| D-25 | overlay-cmdk | business_owner | 1440×900 | light | `label` (`Quick Action`) sr-only | Reported as `sw: 78, cw: 1` (intentional `sr-only`, harmless) | Exclude `sr-only` in sweep or ignore | P2 | DATA-ARTIFACT | `measure.json` | — | won't fix |

## C3 Known Suspects Classification

| # | Suspect | Verdict | Evidence |
| --- | --- | --- | --- |
| 1 | Profile & notifications menus clipping / translucency | **CONFIRMED-APP** (translucency bleed at 1440; no right-edge clip measured) | `contact-tamil-overlays.png` |
| 2 | `+` icon crowding label in Add Customer / Create New Loan | **CONFIRMED-APP** | `contact-desktop.png` + `svgW: 0` hidden duplicate SVG from `icons.jsx` |
| 3 | Dashboard donut centre vs legend, trend axis | **NOT-REPRODUCED** (donut shows 9 total loans, 44%+33%+23%=100%; axis oldest→newest) | `contact-desktop.png` |
| 4 | Payments failed load, Actions column clipped | **PARTIAL** — 500 error banner + Retry works cleanly (`error-500` shot); Actions column is scrolled off right edge at 1440 | `contact-tamil-overlays.png`, `contact-desktop.png` |
| 5 | Organizations table wider than screen at 390 | **CONFIRMED-APP** (390px card header & `34×44` Manage button) | `contact-mobile.png` |
| 6 | CommHub preview / timeline / Tamil | **NOT-REPRODUCED** (preview generated, 16 timeline rows populated, Tamil renders cleanly) | `contact-desktop.png`, `contact-tamil-overlays.png` |
| 7 | Cashbook shows literal `undefined`/`null` | **NOT-REPRODUCED** (`forbiddenPages: 0`, dates render cleanly) | `measure.json` |
| 8 | Command palette focus ring & last row clipped | **CONFIRMED-APP** | `contact-tamil-overlays.png` |
| 9 | Native `<select>` truncating / segmented scrollbar | **NOT-REPRODUCED** in main sweep | `contact-desktop.png` |
| 10 | Remaining `String(x).slice(0,10)` date patterns | **CONFIRMED-APP** (29 sites across 10 files) | grep audit |
| 11 | UTC `new Date().toISOString().slice(0,10)` defaults | **CONFIRMED-APP** (`CreateLoanModal`, `RecordPaymentModal`, `ReportsView`) | grep audit |
| 12 | Two `h1` on one screen | **CONFIRMED-APP (opposite!)** — **0** `<h1>` on all authenticated screens | `measure.json` |
| 13 | `button[class*="group/button"]` 44px mobile rule | **NOT-REPRODUCED** as CSS rule (`group/button` only in `ui/button.jsx`) | grep audit |
| 14 | `aria-progressbar-name` missing | **CONFIRMED-APP** (40 serious axe nodes on Customers) | `measure.json` |
| 15 | Settings / Branches / Platform Settings | **CONFIRMED-APP** (`label` critical axe on 4 Role Approval Limit inputs) | `measure.json` |
| 16 | Dead `[data-theme="dark"]` rule | **CONFIRMED-APP** (`designSystem.css:1562`) | grep audit |
| 17 | `cn` package report | `cn@0.5.2`, `author: undefined`, merges conflicting Tailwind classes (`cn('p-2','p-4') === 'p-4'`) — reported only, not swapped | Node check |
| 18 | Calculator swallows errors & lacks race guard | **CONFIRMED-APP** (`CalculatorView.jsx:25-35`) | grep audit |
| 19 | `receiptFonts` bundle size | **CONFIRMED** (`1,271.68 kB` chunk, dynamic-import candidate in Production step) | baseline build |
