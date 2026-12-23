# FinancePro Design System

> Source of truth derived directly from the live codebase (`frontend/src/styles/designSystem.css`, `frontend/src/styles/tailwind.css`, `frontend/index.html`, `frontend/src/App.jsx`, `frontend/src/components/ui/`, and `frontend/src/config/company.js`).
> **Light theme is the default.** Dark mode uses neutral Charcoal/Zinc surfaces (`.dark` / `[data-theme="dark"]`).

---

## 1. Theme & Color Tokens

Tokens are defined in `frontend/src/styles/designSystem.css` (`:root` for Light default, `.dark, [data-theme="dark"]` for Dark). `frontend/src/styles/tailwind.css` is imported **before** `designSystem.css` and maps shadcn/Tailwind v4 tokens (`--background`, `--card`, `--popover`, `--primary`, etc.) to these CSS custom properties.

### Light Theme (Default — `:root`)

| Role | Token | Value |
| --- | --- | --- |
| Primary Canvas | `--bg-main` | `#F4F6FA` |
| Page Surface / Backing | `--surface-page` | `#EEF1F7` |
| Canvas Gradient | `--bg-top-gradient` / `--fp-canvas-bg` | Static matte `#F7F9FC → #F1F4F9` with 4–5.5% `#004FCB` radial whisper |
| Sidebar / Card / Input | `--bg-sidebar`, `--bg-card`, `--bg-input` | `#FFFFFF` |
| Elevated Surface | `--bg-elevated` / `--bg-subtle` | `#F7F9FF` |
| Chip / Sunken Surface | `--bg-chip`, `--bg-sunken` | `#F3F2F1` |
| Primary Brand Accent | `--primary` / `--accent-highlight` | `#004FCB` |
| Primary Hover | `--primary-hover` | `#003A9B` |
| On Primary | `--on-primary` | `#FFFFFF` |
| Primary Tint / Soft | `--primary-tint` / `--primary-soft` | `#E8EFFD` / `rgba(0, 79, 203, 0.16)` |
| Selected Border | `--selected-border` | `#2557A7` |
| Text Primary | `--text-primary` | `#2D2D2D` |
| Text Secondary / Muted | `--text-secondary`, `--text-muted` | `#595959` |
| Border / Inner | `--border` / `--border-inner` | `#E4E2E0` / `#ECEAE8` |
| Border Strong (intended) | `--border-strong` (line 61) | `#D0CECC` *(see §3 Known Drift — overridden by cyclic rule at line 113!)* |
| Success | `--success` / `--success-soft` | `#15803D` / `rgba(21, 128, 61, 0.12)` |
| Warning | `--warning` / `--warning-soft` | `#7C4A03` / `rgba(161, 98, 7, 0.12)` |
| Danger | `--danger` / `--danger-soft` | `#B91C1C` / `rgba(185, 28, 28, 0.12)` |
| Info | `--info` | `#1E40AF` |
| Money Overdue / Outstanding / Received | `--money-overdue` / `--money-outstanding` / `--money-received` | `#B91C1C` / `#1D4ED8` / `#15803D` |

### Dark Theme (Neutral Charcoal/Zinc — `.dark, [data-theme="dark"]`)

| Role | Token | Value |
| --- | --- | --- |
| Primary Canvas | `--bg-main` / `--surface-page` | `#17181b` / `#17181b` |
| Canvas Gradient | `--bg-top-gradient` | Static neutral charcoal radial whispers (`#434448` / `#242528` over `#17181b`) |
| Sidebar | `--bg-sidebar` | `#202124` |
| Card | `--bg-card` | `#222326` |
| Elevated / Chip | `--bg-elevated`, `--bg-chip` | `#292a2d`, `#2b2c30` |
| Input / Sunken | `--bg-input`, `--bg-sunken` | `#17181b` |
| Primary Brand Accent | `--primary` / `--primary-hover` | `#60A5FA` / `#3B82F6` |
| On Primary | `--on-primary` | `#17181b` |
| Primary Tint / Soft | `--primary-tint` / `--primary-soft` | `rgba(96, 165, 250, 0.16)` / `rgba(96, 165, 250, 0.24)` |
| Accent Highlight | `--accent-highlight` | `#93C5FD` |
| Text Primary | `--text-primary` | `#f4f4f5` |
| Text Secondary / Muted | `--text-secondary`, `--text-muted` | `#A1A1AA` |
| Border / Strong | `--border`, `--border-inner` / `--border-strong` | `#3c3d41` / `#46474a` |
| Success | `--success` / `--success-soft` | `#34D399` / `rgba(52, 211, 153, 0.16)` |
| Warning | `--warning` / `--warning-soft` | `#FBBF24` / `rgba(251, 191, 36, 0.16)` |
| Danger | `--danger` / `--danger-soft` | `#F87171` / `rgba(248, 113, 113, 0.16)` |
| Money Overdue / Outstanding / Received | `--money-overdue` / `--money-outstanding` / `--money-received` | `#F87171` / `#93C5FD` / `#4ADE80` |

---

## 2. Typography & Bilingual Rules

- **Loaded Webfonts (`frontend/index.html`):** Google Fonts `Inter` (`400;500;600;700`) and `Noto Sans Tamil` (`400;500;600;700`).
- **Font Stack:** `--font-sans: 'Inter', 'Noto Sans Tamil', system-ui, -apple-system, sans-serif;` and `--mono: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;`.
- **PDF Receipt/Report Fonts:** Backend bundles `InterVariable.ttf`, `NotoSansTamil-Regular.ttf`, and `NotoSansTamil-Bold.ttf` (`backend/src/assets/fonts/`). Client-side jsPDF fallback uses base64 fonts via `frontend/src/assets/fonts/receiptFonts.js` (lazy-loaded in `pdfReport.js`).
- **Type Scale (`:root`):**
  - `--fs-xs: 12px`, `--fs-sm: 13px`, `--fs-base: 14px`, `--fs-md: 15px` (body default), `--fs-lg: 16px`, `--fs-xl: 18px`, `--fs-2xl: 22px`, `--fs-3xl: 28px`, `--fs-4xl: 34px`, `--fs-5xl: 40px`.
  - Line heights: `--lh-tight: 1.2`, `--lh-snug: 1.35`, `--lh-normal: 1.5`, `--lh-relaxed: 1.65`.
  - Tracking: `--tracking-tight: -0.02em` (headings), `--tracking-wide: 0.04em`, `--tracking-wider: 0.06em`.
- **Numeric Formatting:** Use `.tabular` (`font-variant-numeric: tabular-nums`) on currency amounts, loan numbers, EMI values, dates, badges, and table numeric columns so digits align vertically.
- **Bilingual EN / Tamil (`ta`) Rules:**
  - `document.documentElement.lang` is toggled between `'en'` and `'ta'` and persisted in `localStorage` under `fp_lang`.
  - Apply `.tamil-text` to user-visible localized text, customer names, headings, and navigation labels so Tamil glyphs render cleanly with `Noto Sans Tamil`.
  - On mobile (`<= 768px`), the topbar language switcher renders `EN | த` (compact); on desktop it renders `EN | தமிழ்`.
  - Use `trText(lang, key)` / `trFormat(lang, key, vars)` from `frontend/src/i18n/translations.js` — never hardcode display copy inside components.
  - Ensure wrapping (`overflowWrap: 'anywhere'` or flexible min-width) on Tamil strings because Tamil labels are typically wider than English.

---

## 3. Matte Frosted Glass, Surfaces & Elevation

### Live Matte Frosted Tokens (`--fp-frost-*`)

FinancePro uses a **Matte Frosted Glass** aesthetic (milky, diffused, etched matte — no diagonal white glare, no bright inner highlights, low saturation `110–115%`, and an ultra-subtle `0.024` static SVG noise overlay on `.app-shell::before`). Legacy `--fp-glass-*` and `--glass-bg` tokens alias directly to `--fp-frost-*`.

| Tier | Light | Dark (Landing Charcoal) | Desktop Blur | Mobile (`<= 768px`) |
| --- | --- | --- | --- | --- |
| **Chrome** (`.sidebar`, `.topbar`, `.mobile-bottom-nav`, `.public-header`) | `rgba(255, 255, 255, 0.78)` / border `rgba(15, 23, 42, 0.08)` | `rgba(32, 33, 36, 0.84)` / border `rgba(255, 255, 255, 0.12)` | `blur(18px) saturate(115%)` | `blur(10px) saturate(110%)` |
| **Card / Shell** (`.glass-shell`, `.glass-card`, `.card`, `.stat-tile`, `.auth-card`) | `rgba(255, 255, 255, 0.86)` / border `rgba(15, 23, 42, 0.08)` | `rgba(34, 35, 38, 0.88)` / border `rgba(255, 255, 255, 0.12)` | `blur(10px) saturate(110%)` (only on standalone shells without blurred ancestors) | `none` |
| **Well** (`.glass-well`, `.fp-pill-rail`, `.input`, `.select`, `.textarea`) | `rgba(235, 240, 248, 0.72)` / border `rgba(15, 23, 42, 0.08)` | `rgba(43, 44, 48, 0.68)` / border `rgba(255, 255, 255, 0.10)` | `none` (keeps text, `.tabular`, and `.tamil-text` sharp) | `none` |
| **Modal / Overlay** (`.glass-modal`, `.fp-glass-modal`, `.modal`, `.dropdown-menu`, `.more-sheet`, `FpDialog`, `FpSheet`) | `rgba(255, 255, 255, 0.90)` / border `rgba(15, 23, 42, 0.10)` | `rgba(36, 37, 40, 0.94)` / border `rgba(255, 255, 255, 0.14)` | `blur(20px) saturate(115%)` | `blur(12px) saturate(110%)` |

Backdrops (`.modal-backdrop`, `.more-sheet-backdrop`, `.sidebar-backdrop`, `.public-menu-scrim`, `.modal-backdrop-confirm`, `[data-slot="dialog-overlay"]`, `[data-slot="drawer-overlay"]`) and `.workspace*` containers keep **`backdrop-filter: none`** using the single unified scrim token `--fp-backdrop-scrim` (Light `rgba(15, 23, 42, 0.36)` / Dark `rgba(0, 0, 0, 0.56)` — pure neutral black, zero navy tint; legacy `--scrim-bg` aliases it) so parent+child blur layers never stack. Every scrim is full-viewport (`position: fixed; inset: 0; width: 100vw; height: 100vh; height: 100dvh`) and portaled to `<body>` (Radix/Vaul portals, or `createPortal` for the hand-rolled mobile search overlay and public nav drawer) so it dims 100% of the viewport — docked topbar, floating sidebar, `+` FAB, and mobile bottom nav included — on both mobile (`<=768px`) and desktop (`>768px`).

### Unified Backdrop Scrim & Z-Index Scale

One scale for every modal, dialog, confirmation, drawer, bottom sheet, `CommandPalette` (via `FpDialog`), and mobile navigation menu. Tokens live in `:root` (`--fp-z-*`); the consolidated rules are at the end of `designSystem.css` ("Unified Full-Viewport Backdrop Scrim & Z-Index Scale").

| Layer | Token | Value | Covers |
| --- | --- | --- | --- |
| Page content / sticky headers | `--fp-z-content` | `1` | Sticky table headers, in-flow sticky bars |
| Docked topbar (desktop) | `--fp-z-chrome` | `30` | `.topbar` |
| Floating sidebar / public header / sticky mobile topbar | `--fp-z-chrome-raised` | `40` | `.sidebar`, `.public-header` |
| Mobile `+` FAB | `--fp-z-fab` | `45` | `.mobile-fab-wrap` |
| Mobile bottom nav | `--fp-z-bottom-nav` | `46` | `.mobile-bottom-nav` (`முகப்பு` / `நபர்கள்` / `கடன்கள்` / `வசூல்` / `மேலும்`) |
| Closed drawers / fullscreen detail | `--fp-z-drawer` | `60` | Nav drawer (closed), `.split-detail-mobile-fullscreen`, sidebar tooltip |
| Mobile topbar (detail exception) | `--fp-z-header-mobile` | `70` | Stays above the fullscreen loan-detail panel only; still chrome tier |
| Anchored popovers — **no scrim** | `--fp-z-dropdown` | `75` | Bell notifications, avatar profile menu, search result panels, FAB menu |
| **Full-viewport scrim** | `--fp-z-scrim` | `80` | `.modal-backdrop`, `.more-sheet-backdrop`, `.sidebar-backdrop`, `[data-slot="dialog-overlay"]`, `[data-slot="drawer-overlay"]` |
| **Overlay surface** | `--fp-z-overlay` | `81` | `.modal` / `[data-slot="dialog-content"]`, `.more-sheet`, open nav drawers, public mobile drawer |
| Nested confirmation scrim | `--fp-z-scrim-confirm` | `90` | `.modal-backdrop-confirm` (over a still-open detail dialog) |
| Nested confirmation surface | `--fp-z-overlay-confirm` | `91` | `.modal-confirm` (`ReasonModal`, Reverse Payment) |
| Mobile fullscreen search | `--fp-z-search` | `95` | `.fp-mobile-search-overlay` (opaque surface, no scrim of its own) |
| Toasts | `--fp-z-toast` | `120` | Sonner `[data-sonner-toaster]` — readable above overlays |

Behavior contract: scrim click / `X` / `Escape` closes only the topmost layer (Radix/Vaul handle this natively; same-tier portals stack by DOM order, confirmations use the 90/91 tier); dismissal is guarded only while a critical write is in flight (`RecordPaymentModal`, `PaymentsView` reverse, `CashbookView` handover, `ReasonModal`, `CreateLoanModal`, `AddCustomerModal`); body scroll + pointer events restore immediately on close. Close (`X`) buttons ring on `:focus-visible` only — no blue flash on mouse/tap open. Mobile sheets dock flush (`bottom: 0` / `left: 0`) with `env(safe-area-inset-*)` padding, sliding over the bottom nav/header instead of behind them. Overlay surfaces keep the matte frost tokens above (the surface's own blur is the only blur layer).

### Per-Screen Adaptive Headers (`ScreenHeader.jsx`)

One reusable primitive (`frontend/src/components/ScreenHeader.jsx`, styles in the "Adaptive Screen Headers" section at the end of `designSystem.css`) with composable variants, mapped per screen:

| Screen | Component (repo) | Variant | Desktop (`>768px`) | Mobile (`<=768px`) |
| --- | --- | --- | --- | --- |
| Dashboard | `DashboardView.jsx` (tab `dashboard`) under docked `.topbar` in `App.jsx` | `standard` | Docked topbar IS the standard header (brand left, centered search pill, bell + theme + `EN \| தமிழ்` + avatar right); no extra bar rendered | Same topbar at 56px: `F` mark left, search icon + bell + avatar right; theme/language stay reachable in the profile menu |
| Loan Portfolio | `LoansView.jsx` (tab `loans`; detail is the in-view master/detail pane, no `/loans/:loanId` route) | `collapsing` + tabs | Large title + sticky tab bar under topbar inside `.workspace`; Create Loan action at title row; tabs bound to existing `status` state (`?status=` API + debounce/abort/cursor preserved) | Large title condenses on `.workspace` scroll (rAF-throttled `--sh-p`, transform/opacity only) into compact sticky title + original `.fp-pill-rail` segmented pills (`All`/`Active`/`Overdue`/`Closed` via the shared `SegmentedControl` primitive — rounded rail, filled `#004FCB` active pill with white text in Light, Landing-matched dark active pill; `role="tablist"`/`tab` + arrow-key navigation preserved). The compact-title slot collapses to zero width at rest so pills sit flush left in the bar. No inline search pill (global topbar search only) |
| Customer detail | `CustomersView.jsx` detail `FpDialog` modal (not a route/drawer) | `centered` + `profile` | Centered modal header (back chevron / `Customer Details` / `...` overflow with Edit/Delete/Deactivate) + flat profile summary (initials avatar, name + KYC badge, subtitle, tabular `N Loans • ₹total • trust` stats, no nested borders) | Same centered bar (modal-header sticky geometry via `.sh-centered--bare`) + profile summary directly below; `Escape` closes the overflow menu first, then the modal |
| Collections list | `PaymentsView.jsx` (tab `payments`, nav `Payments`/`வசூல் பதிவு`) | `search` | Sticky rounded-full search pill directly under topbar, bound to the same debounced `textQuery` the global search syncs (client filter over fetched rows — `/payments` has no server search param; keyset `limit=50` load-more unchanged) | Sticky pill with clear `X` when non-empty; topbar keeps bell/avatar |
| Settings | `WorkspaceSettingsView.jsx` (tabs `settings`/`branches`; super-admin platform settings is separate) | `centered` | Centered title bar under topbar (back chevron → home tab, section title, empty action slot keeps title mathematically centered: `40px minmax(0,1fr) 40px` grid, 44px slots on mobile) | Sticky centered bar (solid matte) at workspace top |

**Sticky offset rules:** `--fp-topbar-height` is `60px` on desktop and `56px` on mobile, including the Customer Portal. The `.workspace` is the scroll container and the docked topbar is fixed shell chrome, so ScreenHeader sticky bars use `top: var(--fp-subheader-top)` (`0px`) and stick flush under it. The first page row begins 12px below the desktop header and 10px below the mobile header; horizontal gutters are unchanged. Sticky bars remain solid matte (`var(--bg-card)`) so the blurred topbar is the single `backdrop-filter` layer in the sticky stack. Titles and tabs keep a line-height of at least 1.25 so Tamil marks do not clip; all header buttons ring on `:focus-visible` only. The `.topbar-profile .avatar` fills its chip exactly (`100%`) — no stray ring behind the initials circle.

**Workspace internal padding (outer shell gap ≠ inner padding):** staff `.workspace` uses `padding: 22px 24px 28px` on desktop (top optical rhythm matching the 24px gutter — never crush to 0–4px) and `14px` top / `14px` inline on mobile (12px inline at `<=360px`; bottom clearance `calc(var(--fp-bottom-nav-height) + env(safe-area-inset-bottom) + 28px)`). The outer gap between `.topbar` bottom and the `.workspace` panel border is the shell grid row-gap (12px desktop), matched to the sidebar side gap.

**Dashboard rhythm tokens (desktop golden reference):** Dashboard's measured spacing is the single source of truth for every desktop screen — `--fp-dash-pad-top: 22px`, `--fp-dash-pad-x: 24px`, `--fp-dash-pad-bottom: 28px`, `--fp-dash-header-mb: 16px`, `--fp-dash-grid-gap: 16px`, `--fp-dash-section-gap: 16px`, `--fp-dash-card-pad: 16px` (20px at `>=1536px`, matching KPI cards). Non-Dashboard workspaces carry **no** inline margin (identical content edges to Dashboard: h1 and first card share the same x at every width). Loan Portfolio stack gaps and generic section stacks use the 16px section gap; customer item cards use the 16px dash card padding with the Principal/Interest/Trust strip pinned by `margin-top: auto` so rows stay even when a name wraps.

**In-body page headers (`.fp-page-header` anatomy):** all authenticated screens share `.page-head` / `.page-header` / `.fp-page-header` — flex, `align-items: center`, `space-between`, gap 16px, `min-height: 40px`, `margin-bottom: 16px` (zeroed as a grid/stack child so the parent gap owns spacing — never doubled). Every page `<h1>` is identical: 24px / 700 / line-height 1.25 / −0.02em on desktop, 22px / 1.3 on mobile; optional subtitle 13.5px muted, margin-top 3px. Counts use `.fp-header-badge` (neutral; `--warning` amber tint when pending > 0) inline beside the title via `.fp-title-row`. Desktop Workspace Settings uses the same left-aligned anatomy (no centered chevron — sidebar owns navigation); mobile keeps the centered title + back chevron. Loan Portfolio desktop renders the `.fp-pill-rail` directly on the canvas (borderless hug-width bar, no hollow outer box); mobile keeps the solid sticky bar with horizontally scrollable pills.

### Fallbacks & Transparency Preferences
- `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` disables blur and falls back to solid surfaces.
- `@media (prefers-reduced-transparency: reduce)` disables blur and uses opaque backgrounds.

### Radii & Shadows
- Radii: `--radius-xs: 6px`, `--radius-sm: 8px`, `--radius-chip: 8px`, `--radius: 12px`, `--radius-md: 12px`, `--radius-lg: 20px`, `--radius-xl: 20px`, `--radius-full: 9999px`.
- Shadows: `--shadow-card: none`, `--shadow-hover: 0 1px 2px rgba(15, 23, 42, 0.04)`, `--shadow-pop: 0 4px 14px rgba(15, 23, 42, 0.08)`, `--shadow-modal: 0 12px 32px rgba(15, 23, 42, 0.16)` (stronger in dark mode).
- Focus ring: `--ring-focus: 0 0 0 2px var(--bg-card), 0 0 0 4px var(--primary)`.

### Notes on Legacy / Dual Styling
- `--border-strong` in Light `:root` is `#D0CECC` (non-cyclic), and `--glass-bg` aliases `--fp-frost-modal-bg` so Tailwind `--popover` matches the matte frosted overlay surface.
- `tailwind.css` loads before `designSystem.css`, so `designSystem.css` wins any overlapping selectors.

---

## 4. Core UI Primitives & Controls

- **Pill Rails (`.fp-pill-rail` / `.fp-pill-rail-item`, compact `.fp-pill-rail--sm`):**
  - Used for the `EN | தமிழ்` language switcher (`App.jsx`, `PublicPages.jsx`, `AuthScreen.jsx`, `CustomerPortalView.jsx`), the Light / Dark / System theme segmented control (`App.jsx`), and the shared `<Segmented>` control (`frontend/src/components/ui/primitives.jsx`).
  - Styling uses `--fp-glass-well-bg` + `--fp-glass-well-border`; active state matches `.active`, `[aria-selected="true"]`, or `[aria-pressed="true"]`.
- **Buttons:** Rounded pill / soft-rect styling via `.btn` classes (`btn-primary`, `btn-secondary`, `btn-sm`, `btn-xs`, `btn-icon`, `btn-block`) wrapped in `frontend/src/components/ui/button.jsx`.
- **Icons & Branding:**
  - Primary icon set: `lucide-react` (re-exported centrally through `frontend/src/components/icons.jsx` and imported directly in a few views).
  - Brand mark: `<FinanceProLogo variant="full" | "badge" size={...} />` (`frontend/src/components/FinanceProLogo.jsx`).
  - `@fortawesome/*` is installed and used sparingly via `free-regular-svg-icons` / `free-solid-svg-icons`.
- **Modals, Sheets & Drawers (`frontend/src/components/ui/`):**
  - **Active primitives:** `fp-dialog.jsx` (wraps Radix `dialog.jsx`, turns into a bottom sheet on `<= 768px`), `fp-sheet.jsx` (wraps Vaul `drawer.jsx`, used for mobile More sheet), `dropdown-menu.jsx` (Notifications & Profile menus), `command.jsx` (`Ctrl/Cmd+K` Command Palette), `sonner.jsx` (toasts), `charts.jsx`, `badge.jsx`, `card.jsx`, `button.jsx`, `date-field.jsx`, `empty.jsx`, `avatar.jsx`, `breadcrumb.jsx`, `input.jsx`, `input-group.jsx`, `textarea.jsx`, `progress.jsx`, `skeleton.jsx`, `primitives.jsx`.
  - **Backdrop compat:** `FpDialog` keeps the legacy `.modal-backdrop` overlay class so `ModalA11y.jsx`'s `MutationObserver` early-return keeps working; Radix/Vaul own focus trap, Escape, and scroll lock for portaled dialogs (zero focus-trap regressions vs. hand-rolled legacy dialogs).
  - **Currently unused UI files (0 importers):** `pagination.jsx`, `separator.jsx`, `sheet.jsx`.
- **Pagination Footer Pattern:** Uses `<Pagination>` from `frontend/src/components/ui/primitives.jsx` rendering `.table-footer.pagination-footer` with `.pagination-showing.tabular` (`Showing X of Y`) and a `btn btn-secondary load-more-btn` button.
- **Compact Communication History Pattern (Customer 360°):** Inside `CustomersView.jsx` (lines 450–463), communication logs render in a compact `.stack.stack-gap-2` list of `.list-item` cards with `background: var(--surface-subtle)`, top row showing `channel (outcome)` + ISO date, and `.tamil-text.text-sm` message body below. (The dedicated `CommHubView.jsx` uses a full `.table` on desktop and `.audit-mobile-card` list on mobile.)

---

## 5. Layout & Responsive Architecture

### Authenticated Desktop Shell (`App.jsx`)
- **Docked Top Header (`.topbar`, `--topbar-height: 56px`):** Flush full-width header pinned at the top (`border-radius: 0`, `border-bottom: 1px solid var(--fp-frost-chrome-border)`), holding the clickable `<FinanceProLogo />` on the left, centered desktop inline search pill, notification bell, theme toggle, `EN | தமிழ்` `.fp-pill-rail--sm`, and profile dropdown.
- **Floating Desktop Sidebar (`.sidebar`, `> 768px`, no logo):** Detached floating panel positioned below the docked header (`top: calc(var(--topbar-height) + 14px)`, `left: 14px`, `bottom: 14px`, `border-radius: 20px`), `--sidebar-width: 256px` / collapsed `--sidebar-collapsed: 64px` (persisted in `localStorage` as `financepro_sidebar_collapsed`), with the `PanelLeft` collapse/expand toggle in its top row (`.sidebar-toggle-row`), internal `.sidebar-nav` scrolling, and hover/focus tooltips when collapsed.
- Main workspace container (`.workspace` / `.workspace-dashboard`) aligns to the right of the floating sidebar (`margin-left: calc(var(--sidebar-width) + 14px)` / `calc(var(--sidebar-collapsed) + 14px)`) and below the docked header, with `backdrop-filter: none` and `overflow-y: auto` (`scrollbar-gutter: stable`).
- Keyboard shortcut: `Ctrl/Cmd + K` opens `<CommandPalette />`.

### Authenticated Mobile Shell (`<= 768px`)
- **Bottom Navigation (`.mobile-bottom-nav`)** displays the first 4 permitted `navItems` plus a **More** trigger when `navItems.length > 4`.
- **More Sheet:** Renders `<FpSheet>` (Vaul bottom sheet) listing `navItems.slice(4)`.
- **No mobile sidebar drawer button in staff shell:** `.mobile-menu-btn` is forced to `display: none !important` at `@media (max-width: 768px)` (`designSystem.css:3671`), even though legacy `sidebarOpen` / `mobile-menu-btn` JSX remains in `App.jsx` (and `CustomerPortalView.jsx`, where hiding `.mobile-menu-btn` prevents opening the portal sidebar on mobile!).
- **Topbar:** 64px single-row header (`flex-wrap: nowrap`), compact logo mark (`< 480px`), search icon button opening full-screen search overlay, notification bell, and profile avatar, plus context-aware floating action button (`.mobile-fab-wrap` / `.fab-btn`).
- **Flat-Canvas Floating Cards (`<= 768px`):** Outer `.main-area`, `.card.card-flush:has(.card-list, .audit-mobile-list, .mobile-card-list)`, and `.split-detail` wrappers are flattened (`background: transparent; border: none; box-shadow: none; padding: 0;`) so individual cards float directly on the ambient canvas with a single `14px` horizontal gutter and `12px` vertical gap.
- **Mobile rhythm tokens (`<= 768px` only; desktop frozen):** `--fp-bottom-nav-height: 61px` drives workspace bottom clearance (`nav-height + safe-area + 28px`) and FAB offset (`nav-height + safe-area + 14px`). Page gutter 14px (12px at `<=360px`), workspace top padding 14px, header→content 12px. Mobile `<h1>` is 21px / line-height 1.3 (20px at `<=360px`); all text form controls are `font-size: 16px` (iOS zoom guard); Dashboard quick actions form a single horizontally scrollable pill row; modal close buttons show no focus ring on tap-open. Bottom nav uses strict equal columns (`repeat(5, minmax(0, 1fr))` when all five slots are present) with short Tamil labels (`முகப்பு`, `நபர்கள்`, `கடன்கள்`, `வசூல்`, `மேலும்`).

### Key CSS Breakpoints Verified in `designSystem.css`
- **Desktop/Wide:** `min-width: 1600px`, `min-width: 1536px`, `min-width: 1101px`, `min-width: 1025px`, `min-width: 1024px`.
- **Tablet / Intermediate:** `max-width: 1200px and min-width: 1025px` (KPI cols drop to 2-up), `max-width: 1100px`, `max-width: 1024px`, `max-width: 1023px`, `max-width: 1000px`, `max-width: 950px`, `max-width: 900px`, `max-width: 850px`, `max-width: 800px`, `max-width: 780px`.
- **Mobile:** `max-width: 768px` (main shell breakpoint, bottom nav, FpDialog bottom sheet), `max-width: 700px`, `max-width: 680px`, `max-width: 620px`, `max-width: 560px`, `max-width: 540px`, `max-width: 520px`, `max-width: 480px`, `max-width: 380px`.
- **Media Capabilities:** `@media (hover: hover)`, `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-reduced-motion: reduce)`.

### Public Routes & Branding (`PublicPages.jsx`, `AuthScreen.jsx`, `company.js`)
- Public routes: `/`, `/loans` (products when logged out), `/calculator`, `/faq`, `/contact`, `/privacy`, `/terms`, `/grievance`, `/customer/login`, `/staff/login`.
- Verified brand identity (`frontend/src/config/company.js`): **Atriowings Technologies**, Korattur, Chennai, Tamil Nadu 600080, `+91 88259 48859`, `info@atriowings.in`, `https://www.atriowings.in/`. Unverified fields (`registration`, `whatsapp`, `hours`, `grievanceOfficer`, `supportResponseTime`) stay empty strings so UI omits them.

---

## 6. Motion & Accessibility

- **CSS Durations & Easing:** `--dur-fast: 120ms`, `--dur: 170ms`, `--dur-slow: 240ms`; `--ease: cubic-bezier(0.4, 0, 0.2, 1)`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`.
- **Keyframes (`designSystem.css`):** `sidebarTooltipIn`, `dropdown-in`, `backdrop-in`, `modal-in`, `spin`, `pop-up`, `topbarTitleIn`, `notifDotPulse`, `moreSheetSlideUp`, `chartDraw`, `chartAreaFade`, `rupee-note-drift`, `landing-pane-in`, `landing-showcase-enter`, `landing-showcase-photo-in`, `landing-ribbon-scroll`.
- **Motion Library:** `motion/react` via `frontend/src/lib/motion.js` (`SPRING`, `TWEEN`, `motionTransition`, `useReducedMotion`).
- **Reduced Motion:** Multiple `@media (prefers-reduced-motion: reduce)` blocks disable transitions/animations across app chrome, charts, rupee scattering, and landing animations.
- **Escape & Focus Management:**
  - `FpDialog` uses Radix Dialog (native focus trap + Escape close + overlay click).
  - `FpSheet` uses Vaul Drawer (native swipe-to-dismiss + Escape close).
  - `useModalA11y(lang)` (`frontend/src/components/ModalA11y.jsx`) observes `.modal-backdrop .modal` via `MutationObserver` to progressively enhance hand-rolled modals with `role="dialog"`, `aria-modal`, Escape close, focus trap/restore, and body scroll lock.
  - Note: `App.jsx` also carries a few redundant manual Escape listeners (e.g., for `notifOpen`/`profileOpen` Radix dropdowns and `moreSheetOpen` Vaul drawer).
- **Scroll Containers:** Flex/grid scroll regions use `min-height: 0` (e.g., `designSystem.css` lines 688, 1052, 3315–3369, 4703) to prevent nested scroll traps and clipping inside fixed-height shells.

---

## 7. Practical Do / Don't Checklist

### Do
- Use CSS variables from `designSystem.css` (`--bg-card`, `--primary`, `--text-muted`, `--border`, `--money-*`) instead of hardcoded hex values.
- Use `.fp-pill-rail` / `.fp-pill-rail-item` (and `--sm`) for segmented controls, toggles, and tab switchers.
- Wrap user-visible copy in `trText(lang, '...')` / `trFormat(...)`, add both EN and TA entries in `frontend/src/i18n/translations.js`, and apply `.tamil-text` on localized labels.
- Add `.tabular` on all monetary values, counts, IDs, dates, and table numeric columns.
- Use `FpDialog` for modals, `FpSheet` for mobile bottom sheets, `DropdownMenu` for popovers, and `<Pagination>` from `primitives.jsx` for load-more footers.
- Keep new scroll containers inside flex/grid parents with `min-height: 0`.
- Test every new screen in Light, Dark, Tamil (`ta`), Desktop (`1440px`), and Mobile (`390px`).

### Don't
- Don't reference obsolete dark-only palette hexes (`#0B0F14`, `#22C3D6` cyan) from old docs.
- Don't stack extra `backdrop-filter: blur(...)` rules inside cards that already sit inside `.workspace` or `.modal`.
- Don't use `--border-strong` in Light mode until the cyclic definition at `designSystem.css:113` is removed.
- Don't import unused UI stubs (`ui/pagination.jsx`, `ui/separator.jsx`, `ui/sheet.jsx`); use `primitives.jsx` and `fp-sheet.jsx`.
- Don't add new hand-rolled modal Escape handlers on top of `FpDialog` / `FpSheet` / `DropdownMenu`.
- Don't hardcode unverified company contact info or legal claims outside `frontend/src/config/company.js`.
