# FinancePro Design System (`DESIGN.md`)

A calm, airy, trustworthy fintech SaaS system shared across Web (`1280px`–`1440px+`), Mobile (`< 768px`), Light & Dark modes, and `EN | தமிழ்` bilingual UI.

---

## 1. Visual Identity & Surfaces

- **Tone:** Calm, operational, precision-first. No flashy neon, purple defaults, gradient text on product UI, or loud alerts for routine actions.
- **Typography:**
  - Latin: `Inter` (`--font-sans`)
  - Tamil: `Noto Sans Tamil` (bundled fallback, `.tamil-text` helper)
  - Numerics: **`tabular-nums`** (`font-variant-numeric: tabular-nums`) on **all** `₹` amounts, loan/receipt IDs, percentages, timers, dates, counts, and numeric table columns.
- **Elevation:** Declare elevation once per surface (hairline border **or** soft shadow — never heavy shadow + thick border together).
- **Radii:**
  - Cards & sections: `16px` (`rounded-2xl`)
  - Inputs / inner wells: `12px` (`rounded-xl`)
  - Buttons, search bars, tabs, badges, voice pill: `9999px` (`rounded-full`)

---

## 2. Semantic Color & 3-Context `StatusBadge` System

Use `StatusBadge` (`frontend/src/components/ui/StatusBadge.jsx`) as the single source of truth — **do not** use generic pastel `rounded-full` bordered pills (`bg-emerald-50 border-emerald-200`, etc.) for status labels.

### Context Variants
| Variant | Where Used | Appearance |
| :--- | :--- | :--- |
| **`table`** *(default)* | Dense tables & lists (`EMI Schedule`, `Payments`, `Loans`, `Requests`, `Cashbook`, `Customers`) | **Routine states:** NO background, NO border, NO pill box — crisp `6px` dot + neutral readable text (`text-[13px] font-medium text-slate-700 dark:text-slate-200`).<br>**Exception states** (`Partially Paid`, `Overdue`, `Defaulted`, `Due Soon`, `Pending`, `Rejected`, `Failed`, `On Hold`, `Reversed`): tight **borderless flat tint tag** (`rounded-[5px] px-2 py-0.5 text-[12px]`, NO dot, NO border). |
| **`tag`** | Hero / Loan Detail headers, card headers, drawer headers | Sharp **flat dotless tag** (`rounded-[5px] px-2.5 py-1 text-[11px] font-semibold`, NO dot, NO border). `uppercase tracking-[0.04em]` **only for English** (skipped automatically for Tamil script). |
| **Print (`print:` built-in / `variant="print"`)** | Print / Save-to-PDF statements | Pure **hairline ink tag**: white background, dark ink, hairline border (`border-slate-400`, or `border-rose-700` for critical exceptions), `rounded-[4px]`, `10px`, dot hidden (`print:hidden`). |

### Single-Meaning Color Map
| Family | Dot | Flat Tag / Exception Tint (Light / Dark) | Canonical States |
| :--- | :--- | :--- | :--- |
| **Emerald** | `bg-emerald-500` | `bg-emerald-500/10 text-emerald-800` / `dark:bg-emerald-400/15 dark:text-emerald-300` | `Active`, `Paid`, `Approved`, `Collected`, `Settled`, `Verified`, `Completed` |
| **Amber** | `bg-amber-500` | `bg-amber-500/12 text-amber-900` / `dark:bg-amber-400/15 dark:text-amber-300` | `Partially Paid`, `Pending`, `Due Soon`, `On Hold`, `Paused` *(never `Upcoming`/`Scheduled`)* |
| **Neutral Slate** | `bg-slate-400 dark:bg-slate-500` | `bg-slate-500/10 text-slate-700` / `dark:bg-slate-400/15 dark:text-slate-300` | **`Upcoming`**, **`Scheduled`**, `Draft`, `Closed`, `Inactive`, `Cancelled` |
| **Soft Blue** | `bg-blue-500` | `bg-blue-500/10 text-blue-800` / `dark:bg-blue-400/15 dark:text-blue-300` | `In Progress`, `Under Review`, `Processing`, `Open` |
| **Rose** | `bg-rose-500` | `bg-rose-500/10 text-rose-800` / `dark:bg-rose-400/15 dark:text-rose-300` | `Overdue`, `Rejected`, `Defaulted`, `Failed`, `Reversed`, and **only** the tiny pulsing recording dot (`●`) |

**Hard Rules:**
- **Never** style `Upcoming` or `Scheduled` with amber/yellow.
- **Never** style harmless/reversible buttons (like `Pause`) or routine timers in red.
- Use brand blue (`#004FCB` / `#1D4ED8` / `#2563EB`) for primary actions and active states.

---

## 3. Navigation, Tabs & Filters

### Back Pattern (`BackNav`)
- **Do not** combine `← Back to [Parent] / [ID]` directly above a bold `[ID]` `<h1>` headline.
- Use `BackNav` (`frontend/src/components/ui/BackNav.jsx`): a clean, borderless `← Back to [Parent]` button (`min-h-[44px]` touch target on mobile, `focus-visible` ring) when the title repeats below.
- Reserve breadcrumbs strictly for deep hierarchies where the current page label is **not** repeated immediately beneath.

### Mobile Single-Bar Detail Header & Inline Copy
- On mobile (`< 768px`), detail views render **one unified `h-14` header bar** (`[ < Back ] [ Entity ID (tabular-nums truncate) ] [ Print ghost icon ] [ Avatar menu ]`) with zero stacked duplicate `< Back` sub-bars.
- Move secondary utilities (**Appearance** `Light / Dark` and **Language** `EN / தமிழ்`) inside the **Avatar menu** on `< 768px` so the mobile topbar stays calm and single-purpose.
- Place **Copy ID** buttons directly beside the hero entity ID (`LN-2026-687543 [copy]`), never orphaned in the header bar.
- On desktop (`>= 768px`), label the topbar context as `Loan Details` (avoiding title clash with `← Back to My Loans`), use a calm muted `EN | தமிழ்` soft-slate track (no solid royal-blue pill competing with the avatar), and use `Sun` / `Moon` icons in `ThemeToggle`.

### Two-Level Tab & Filter Hierarchy (No Pill-on-Pill)
- **Level 1 — Primary Section Tabs (`UnderlineTabs`, `frontend/src/components/ui/UnderlineTabs.jsx`):**
  - Clean horizontal strip on a subtle bottom hairline (`border-b border-slate-200 dark:border-slate-800`).
  - **NO pill borders, NO solid blue background fills, NO nested mini-pill badges.**
  - Active tab: crisp `2px` brand-blue bottom bar + strong slate text; **label-only by default (`showCounts={false}`)** to keep tab headers clean (opt in with `showCounts={true}` only when needed).
  - Scroll-safe (`overflow-x-auto max-w-full`) on mobile & Tamil; keyboard accessible (`ArrowLeft`/`ArrowRight`/`Home`/`End`).
- **Level 2 — Table / List Sub-Filters (`SegmentedFilter`, `frontend/src/components/ui/SegmentedFilter.jsx`):**
  - Concentric `rounded-full` neutral track (`bg-slate-100/90 ring-1 ring-slate-200/70 p-1` light / `dark:bg-slate-800/80 dark:ring-slate-700/60`) with **Option 2 — Solid Brand Blue** active pill (`bg-blue-600 text-white shadow-xs hover:bg-blue-700`, kept `#2563EB` in Dark mode too for crisp `#FFFFFF` contrast).
  - Standalone wrapping filter chips (e.g., mobile quick-filter chips in `GlobalSearch`) match Option 2 (`rounded-full bg-blue-600 text-white` active vs `bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300` inactive).
  - **Label-only by default (`showCounts={false}`)** to avoid duplicating counts already shown on Level 1 `UnderlineTabs` and table summary lines (`Showing X of Y installments`). Opt in with `showCounts={true}` only when a standalone screen genuinely needs inline pill counts (`text-white/90 tabular-nums` when active).
  - Dynamic left/right edge fades match the track background and appear only when items overflow on narrow viewports or Tamil labels.
  - **NO harsh solid black pill buttons and NO legacy gradients.** Keep filter buckets strictly faithful to real row statuses (e.g., never lump `Partially Paid` or `Pending` into `Upcoming`).

---

## 4. Tables, Lists, KPI Cards & Zero Clipping

### Customer Overview KPI Card (Option 3 — Unified Hero + 3 Divided Tiles)
- Replace 4 tall stacked count cards with **one** `rounded-2xl` surface card (`bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden`):
  - **Hero (`ACTIVE LOANS`):** Neutral dark slate `tabular-nums` metric (`text-3xl sm:text-[34px]`), never green so it never contradicts an overdue warning beneath it. Show a real-data-only signal strip (`overdueCount > 0` → rose pill, `active > 0` & no overdue → emerald pill, `0` active → calm empty hint).
  - **3 Divided Tiles (`Lenders | Pending | Total Loans`):** `grid-cols-3 divide-x` row (horizontal divider on mobile, vertical hairline on `md:`) with neutral `tabular-nums` counts (`Pending` shifts to calm amber only when `> 0`).
  - **No progress bars on count metrics** — reserve bars strictly for true ratios (`paid / total`).

- Matching `<th>` and `<td>` alignment:
  - Text, names, dates, IDs: `text-left`
  - Currency, counts, percentages, trailing status pills: `text-right` + `tabular-nums`
- Uniform horizontal cell padding (`px-4` desktop; `pl-5` first column / `pr-5` last column for rounded card tables).
- **Zero clipping:** Never wrap tables or focusable rows inside fixed-height `overflow-hidden` boxes. Use `overflow-x-auto` inner scroll wrappers and `rounded-b-2xl` / full-row card fallbacks on mobile (`< 768px`).
- **Pluralization:** Always use `pluralize()` / `formatCount()` (`frontend/src/lib/format.js`) or dedicated singular/plural `translations.js` keys (`1 loan` vs `2 loans`, `1 day overdue` vs `5 days overdue`).

---

## 5. Voice Input Concentric Pill (`VoiceInput.jsx`)

All inline voice-enabled input pills (Smart EMI Planner, AI Chat, Global Search) share one calm flex layout:

- Wrapper: `44px` tall (`rounded-full`), `padding: 0 5px 0 15px`, `gap: 8px` (concentric `5px` inset around `h-8 w-8` / `32px` right-edge circle).
- Exact right-side order (left → right):
  `[transcript input (flex-1 min-w-0)]  [× Clear]  |  [● 0:04 timer]  [Pause / Resume circle]`
  - Timer acts as a visual & physical mis-tap buffer between `× Clear` and `Pause / Resume`.
- Colors:
  - `recording`: pulsing `h-2 w-2` red dot **only**; neutral slate timer; neutral slate `Pause` button.
  - `paused`: static amber dot; frozen neutral slate timer; soft blue `Resume` button.
  - `× Clear`: muted gray at rest; soft red only on hover/focus-visible.
- Submit gating: `Send` / `Suggest Plan` remain **disabled** when input/transcript is empty (even during `recording`).
- True 3-state machine: `idle` → `recording` ↔ `paused` (Pause never auto-sends; Resume appends text & continues timer; empty recording shows warning notice/toast).

---

## 6. Motion, Accessibility & Responsive Standards

- **Transitions:** Always list explicit properties (`transition-colors`, `transition-transform`, `transition-[border-color,box-shadow]`). Never `transition: all` / `transition-all`.
- **Reduced Motion:** Respect `prefers-reduced-motion` via CSS media queries and `useReducedMotion()`.
- **Focus:** Use `:focus-visible` rings (`focus-visible:ring-2 focus-visible:ring-blue-500/40`). Never remove outlines without a visible replacement.
- **Touch & Mobile (`< 768px`):**
  - `min-h-[44px]` touch targets for primary buttons and back nav.
  - Zero horizontal page overflow (`scrollWidth <= innerWidth`).
  - Dense tables switch to stacked cards (`md:hidden` / `hidden md:block`).
  - Comfortable bottom padding (`pb-24 md:pb-8`) for bottom-nav / FAB clearance.
- **i18n (`EN | தமிழ்`):** All user-facing labels/states go through `trText` / `trFormat`; never hardcode English-only UI copy in shared components.

---

## 7. Splash Screen (`SplashScreen.jsx` + `index.html`)

- **Canvas Tokens:** Light `#F4F6FA` / Dark `#17181b` (matched in `index.html` pre-paint `<script>`, `theme-color` light/dark meta tags, and `VitePWA` manifest).
- **Lockup:** Existing `FinanceProLogo` badge SVG (`52px`) → `FinancePro` wordmark → thin `2px` (`w-28`) rounded-full indeterminate brand-blue hairline bar (`#2563EB` light / `#60A5FA` dark).
- **Timing:** `480ms` minimum visible duration **only on first load per browser tab session** (`sessionStorage.fp_splash_seen`), `3500ms` safety fail-safe cap, `300ms` opacity/scale exit fade, then fully unmounted.
- **Accessibility & Print:** `role="status"`, `aria-live="polite"`, localized `EN | தமிழ்` `aria-label`, `print:hidden`, and `prefers-reduced-motion: reduce` disables shimmer/scale motion (static blue bar + quick `150ms` fade).

---

## 8. Do / Don't Summary

- **Do:** Use `StatusBadge`, `BackNav`, `pluralize`, `tabular-nums`, explicit transitions, honest click affordances (`hover` lift + trailing `ChevronRight`), real loading skeletons, empty states, and error + Retry actions.
- **Don't:** Use amber for `Upcoming`/`Scheduled`, render red `Pause` buttons or timers, clip table rows with `overflow-hidden`, mix `Back to` with duplicate breadcrumbs, leave fake/dead action buttons, or invent mock data.
