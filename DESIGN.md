# FinancePro Design System

> Source of truth derived directly from the live codebase (`frontend/src/styles/designSystem.css`, `frontend/src/styles/tailwind.css`, `frontend/index.html`, `frontend/src/App.jsx`, `frontend/src/components/ui/`, and `frontend/src/config/company.js`).
> **Light theme is the default.** Dark mode uses neutral Charcoal/Zinc surfaces (`.dark` / `[data-theme="dark"]`).

---

## 1. Theme & Color Tokens

Tokens are defined in `frontend/src/styles/designSystem.css` (`:root` for Light default, `.dark, [data-theme="dark"]` for Dark). `frontend/src/styles/tailwind.css` is imported **before** `designSystem.css` and maps shadcn/Tailwind v4 tokens (`--background`, `--card`, `--popover`, `--primary`, etc.) to these CSS custom properties.

### Light Theme (Default — `:root`)

| Role | Token | Value |
| --- | --- | --- |
| Primary Canvas | `--bg-main` | `#FFFFFF` |
| Page Surface / Backing | `--surface-page` | `#E8EEFA` |
| Canvas Gradient | `--bg-top-gradient` / `--fp-canvas-bg` | `linear-gradient(155deg, #E8EFFD 0%, #EEF4FF 48%, #E4ECFB 100%)` |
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
| Primary Canvas | `--bg-main` / `--surface-page` | `#09090B` / `#0B0B0F` |
| Canvas Gradient | `--bg-top-gradient` | `none` |
| Sidebar | `--bg-sidebar` | `#111113` |
| Card | `--bg-card` | `#18181B` |
| Elevated / Chip | `--bg-elevated`, `--bg-chip` | `#27272A` |
| Input / Sunken | `--bg-input`, `--bg-sunken` | `#09090B` |
| Primary Brand Accent | `--primary` / `--primary-hover` | `#60A5FA` / `#3B82F6` |
| On Primary | `--on-primary` | `#09090B` |
| Primary Tint / Soft | `--primary-tint` / `--primary-soft` | `rgba(96, 165, 250, 0.16)` / `rgba(96, 165, 250, 0.24)` |
| Accent Highlight | `--accent-highlight` | `#93C5FD` |
| Text Primary | `--text-primary` | `#FAFAFA` |
| Text Secondary / Muted | `--text-secondary`, `--text-muted` | `#A1A1AA` |
| Border / Strong | `--border`, `--border-inner` / `--border-strong` | `#27272A` / `#3F3F46` |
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

## 3. Glassmorphism, Surfaces & Elevation

### Live Glass Tokens (`--fp-glass-*`)

| Tier | Light | Dark | Blur |
| --- | --- | --- | --- |
| **Shell** (`.fp-glass-shell`, `.sidebar`, `.topbar`, `.workspace`, `.public-header`) | `rgba(255, 255, 255, 0.42)` / border `rgba(255, 255, 255, 0.72)` | `rgba(34, 35, 38, 0.52)` / border `rgba(255, 255, 255, 0.12)` | `blur(22px) saturate(150%)` |
| **Card** (`.fp-glass-card`, `.card`, `.stat-tile`, `.settings-section`, `.audit-card`, `.auth-card`) | `rgba(255, 255, 255, 0.80)` / border `rgba(255, 255, 255, 0.94)` | `rgba(255, 255, 255, 0.085)` / border `rgba(255, 255, 255, 0.15)` | none (inherits shell backdrop) |
| **Well** (`.fp-glass-well`, `.fp-pill-rail`, `.input`, `.select`, `.textarea`, `.search-pill`) | `rgba(219, 231, 250, 0.52)` / border `rgba(255, 255, 255, 0.68)` | `rgba(12, 13, 15, 0.34)` / border `rgba(255, 255, 255, 0.09)` | none |
| **Modal / Overlay** (`.fp-glass-modal`, `.modal`, `.dropdown-menu`, `.more-sheet`, `[data-slot="dialog-content"]`, `[data-slot="drawer-content"]`) | `rgba(248, 251, 255, 0.92)` / border `rgba(255, 255, 255, 0.95)` | `rgba(28, 29, 32, 0.92)` / border `rgba(255, 255, 255, 0.16)` | `blur(28px) saturate(170%)` |

Backdrops (`.modal-backdrop`, `.more-sheet-backdrop`, `[data-slot="dialog-overlay"]`, `[data-slot="drawer-overlay"]`) apply `backdrop-filter: blur(16px)` with `--scrim-bg: rgba(0, 0, 0, 0.45)`.

### Fallbacks & Transparency Preferences
- `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` disables blur and falls back to solid surfaces.
- `@media (prefers-reduced-transparency: reduce)` disables blur and uses opaque backgrounds.

### Radii & Shadows
- Radii: `--radius-xs: 6px`, `--radius-sm: 8px`, `--radius-chip: 8px`, `--radius: 12px`, `--radius-md: 12px`, `--radius-lg: 20px`, `--radius-xl: 20px`, `--radius-full: 9999px`.
- Shadows: `--shadow-card: none`, `--shadow-hover: 0 1px 2px rgba(15, 23, 42, 0.04)`, `--shadow-pop: 0 4px 14px rgba(15, 23, 42, 0.08)`, `--shadow-modal: 0 12px 32px rgba(15, 23, 42, 0.16)` (stronger in dark mode).
- Focus ring: `--ring-focus: 0 0 0 2px var(--bg-card), 0 0 0 4px var(--primary)`.

### Known Token Drift / Bugs (Verified in Live Code)
1. **Cyclic `--border-strong` in Light `:root`:** Line 61 defines `--border-strong: #D0CECC;`, but line 113 redefines `--border-strong: var(--border-strong);` — a CSS cycle that makes `--border-strong` guaranteed-invalid in Light mode.
2. **Opaque `--glass-bg` vs translucent `--fp-glass-*`:** `--glass-bg` is `#FFFFFF` (Light, line 90) and `#18181B` (Dark, line 261), used by Tailwind's `--popover`, while `.modal`/`.dropdown-menu`/`.more-sheet` use translucent `--fp-glass-modal-bg` (`rgba(..., 0.92)`).
3. **Stacked `backdrop-filter` layers:** `.topbar` (`blur(22px)`), `.workspace` (`blur(22px)`), `.modal-backdrop` (`blur(16px)`), and `.modal` (`blur(28px)`) stack multiple blur compositing layers, which can degrade mobile GPU performance.
4. **Stale header comment:** Line 3 of `designSystem.css` still reads *"Premium fintech dark interface — inspired by Linear / Vercel / Stripe."* even though Light is the default theme.
5. **Dual Tailwind + legacy CSS layering:** `tailwind.css` loads first, and `designSystem.css` (6,414 lines) overrides overlapping selectors. Some landing sections (`.landing-mode-card`, `.landing-trust-panel`) are redefined multiple times across lines 5409–6239.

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
  - **Currently unused UI files (0 importers):** `pagination.jsx`, `separator.jsx`, `sheet.jsx`.
- **Pagination Footer Pattern:** Uses `<Pagination>` from `frontend/src/components/ui/primitives.jsx` rendering `.table-footer.pagination-footer` with `.pagination-showing.tabular` (`Showing X of Y`) and a `btn btn-secondary load-more-btn` button.
- **Compact Communication History Pattern (Customer 360°):** Inside `CustomersView.jsx` (lines 450–463), communication logs render in a compact `.stack.stack-gap-2` list of `.list-item` cards with `background: var(--surface-subtle)`, top row showing `channel (outcome)` + ISO date, and `.tamil-text.text-sm` message body below. (The dedicated `CommHubView.jsx` uses a full `.table` on desktop and `.audit-mobile-card` list on mobile.)

---

## 5. Layout & Responsive Architecture

### Authenticated Desktop Shell (`App.jsx`)
- Fixed/collapsible left **Sidebar** (`--sidebar-width: 256px`, collapsed `--sidebar-collapsed: 64px`, persisted in `localStorage` as `financepro_sidebar_collapsed`). Shows tooltips (`.sidebar-collapsed-tooltip`) when collapsed.
- Sticky **Topbar** (`--topbar-height: 56px`): active page title, desktop inline search pill (quick-jumps to loans/customers), notification bell dropdown, desktop theme toggle, `EN | தமிழ்` `.fp-pill-rail--sm`, divider, and profile avatar dropdown (includes role/scope badges, language toggle, Light/Dark/System segmented control, settings link, and sign out).
- Main workspace container (`.workspace` / `.workspace-dashboard`) renders RBAC-gated views plus a timed Support Access banner when a Super Admin enters a tenant workspace.
- Keyboard shortcut: `Ctrl/Cmd + K` opens `<CommandPalette />`.

### Authenticated Mobile Shell (`<= 768px`)
- **Bottom Navigation (`.mobile-bottom-nav`)** displays the first 4 permitted `navItems` plus a **More** trigger when `navItems.length > 4`.
- **More Sheet:** Renders `<FpSheet>` (Vaul bottom sheet) listing `navItems.slice(4)`.
- **No mobile sidebar drawer button in staff shell:** `.mobile-menu-btn` is forced to `display: none !important` at `@media (max-width: 768px)` (`designSystem.css:3671`), even though legacy `sidebarOpen` / `mobile-menu-btn` JSX remains in `App.jsx` (and `CustomerPortalView.jsx`, where hiding `.mobile-menu-btn` prevents opening the portal sidebar on mobile!).
- **Topbar:** 64px sticky rounded bottom (`border-radius: 0 0 20px 20px`), compact logo, `EN | த` toggle, Row 2 mobile search pill, plus context-aware floating action button (`.mobile-fab-wrap` / `.fab-btn`).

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
