# FinancePro — Design System

Source of truth: `frontend/src/styles/designSystem.css` (tokens + component classes), loaded after `styles/tailwind.css`.

## Brand and identity
- Premium fintech operations UI: calm surfaces, strong numeric legibility, restrained chrome, glass only for floating layers (popovers, modals, sheets, toasts).
- **Primary:** `#004FCB` (light), `#60A5FA` on dark surfaces (`--primary-hover: #003A9B` light / `#3B82F6` dark). White text on primary in light.
- **Typography:** `Inter` for Latin and UI, `Noto Sans Tamil` for Tamil (`--font-sans`). `.tamil-text` class applies the Tamil stack. Numbers use tabular figures (`.tabular`, `.num-right`).
- **Language:** English and Tamil everywhere; every new string must be added to both dictionaries in `src/i18n/translations.js`. Tamil text should not be truncated mid-word; layouts must tolerate longer Tamil labels.
- **Money:** shared formatter in `src/i18n/translations.js` — Indian grouping (`₹12,34,567`), `—` for missing values, sign before `₹` for negative amounts, compact chart ticks (`₹2.1 L`, `₹1.2 Cr`).

## Color tokens
| Role | Light | Dark |
| --- | --- | --- |
| `--bg-main` | `#FFFFFF` | `#09090B` |
| `--bg-card` / `--bg-input` | `#FFFFFF` | `#18181B` / `#09090B` |
| `--bg-elevated` / `--bg-chip` | `#F7F9FF` / `#F3F2F1` | `#27272A` |
| `--bg-sunken` | `#F3F2F1` | `#09090B` |
| `--primary` | `#004FCB` | `#60A5FA` |
| `--text-primary` / `--text-muted` | `#2D2D2D` / `#595959` | `#FAFAFA` / `#A1A1AA` |
| `--border` / `--border-inner` | `#E4E2E0` / `#ECEAE8` | `#27272A` |
| `--success` | `#15803D` | `#34D399` |
| `--warning` | `#7C4A03` | `#FBBF24` |
| `--danger` | `#B91C1C` | `#F87171` |
| `--info` | `#1E40AF` | `#60A5FA` |

Semantic soft tints use `rgba(...)` at ~0.12–0.16 alpha (`--success-soft`, `--warning-soft`, `--danger-soft`, `--primary-soft`, `--neutral-soft`). Money colors: `--money-received`, `--money-outstanding`, `--money-overdue`, `--money-muted`. Floating layers use `--glass-bg`, `--glass-border`, `--glass-shadow`, `--scrim-bg`.

Dark theme is applied with `.dark` (Tailwind) on the root; tokens override automatically. Light is the default.

## Layout and spacing
- Spacing scale: `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 20px`, `--space-6: 24px`, `--space-8: 32px`, `--space-10: 40px`, `--space-12: 48px`.
- App shell: sidebar `--sidebar-width: 256px` (collapsed `64px`), topbar `--topbar-height: 56px`; sidebar collapses to a drawer at `≤1024px`.
- 12-column grid (`.grid-12`, `.col-*`). Cards `padding: var(--space-5)` with `--radius-lg`; tables flush inside cards.
- Breakpoints used for responsive behavior: `≤1024px` (tablet/sidebar), `≤768px` (mobile cards, sheet dialogs), `≤480px` (compact controls).

## Radii
`--radius-xs: 6px` · `--radius-sm: 8px` · `--radius-chip: 8px` · `--radius: 12px` · `--radius-md: 12px` · `--radius-lg: 20px` · `--radius-xl: 20px` · `--radius-full: 9999px`. Pills/badges use full radius; inputs, buttons, selects use `--radius`; compact controls use `--radius-sm`.

## Type scale
`--fs-xs: 12px` · `--fs-sm: 13px` · `--fs-base: 14px` · `--fs-md: 15px` · `--fs-lg: 16px` · `--fs-xl: 18px` · `--fs-2xl: 22px` · `--fs-3xl: 28px` · `--fs-4xl: 34px` · `--fs-5xl: 40px`. Line heights: `--lh-tight: 1.2`, `--lh-snug: 1.35`, `--lh-normal: 1.5`, `--lh-relaxed: 1.65`. Tracking: `-0.02em` tight headings, `0.04em`/`0.06em` uppercase labels.

## Elevation, focus, motion
- Shadows: `--shadow-card`, `--shadow-hover`, `--shadow-pop`, `--shadow-modal` (subtle in light, near-flat cards; stronger popovers/modals in dark).
- Focus ring: `--ring-focus: 0 0 0 2px var(--bg-card), 0 0 0 4px var(--primary)` — applied to inputs, selects, buttons, segmented controls, dropdown items.
- Motion tokens: `--dur-fast: 120ms`, `--dur: 170ms`, `--dur-slow: 240ms`; `--ease: cubic-bezier(0.4, 0, 0.2, 1)`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`. `prefers-reduced-motion` disables transforms/animation.

## Components and interaction rules
- **Buttons** (`.btn`, `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-danger`, `.btn-xs/.btn-sm`): fixed 16px icon box via `--fa-icon-width/height` (icons.jsx), `gap: 10px`; icon buttons ≥36px (44px on mobile topbar/touch controls).
- **Inputs / selects** (`.input`, `.select`, `.textarea`): 38px min height, `--radius`, 1px `--border`, primary border + focus ring on focus. Long select values truncate with ellipsis and expose the full value via `title`. Search placeholders shorten under 480px, with thin-space+ellipsis (`…`) and single-line ellipsis.
- **Segmented control** (`.segmented`): pill track on `--bg-elevated`; active item raised with `--bg-elevated` + border; on ≤480px it scrolls horizontally with hidden scrollbar and a right-edge fade mask only when overflowing.
- **Badges / pills** (`.badge`, `.kyc-pill`, `.pill-meta`): full radius, soft semantic tints, aligned with their row; KYC/status badges sit as pills in the customer card header.
- **Tables** (`.table`): flush, 12px/16px cells, right-aligned tabular numerics, sticky card headers; secondary notes (e.g., payment reversal reasons) render on their own full-width row rather than squeezing cells. Action cells use `.table-actions` with `flex-wrap: nowrap`, min-width 72px. Under ≤1024px hide low-priority columns; mobile uses card lists (`.mobile-only`, `.audit-mobile-card`) where each card keeps amount on its own row below name.
- **Dialogs / sheets** (`FpDialog`): centered glass card on desktop, bottom sheet on ≤768px. No blur on dialog content (crisp text); backdrop uses `--scrim-bg`.
- **Dropdowns / menus**: anchored to trigger, `sideOffset={8}`, `collisionPadding={16}`, `avoidCollisions`; max width `min(17.5rem/15rem, calc(100vw - 2rem))` so they stay inside the viewport.
- **Command palette**: focus ring wraps the whole search field; search icon visible; list bottom padding keeps the last row off the rounded edge.
- **Toasts** (Sonner): top-center, glass surface, semantic rich colors, close button inside the toast padding, max 3 visible.
- **Progress bars**: muted `--border` track with full radius and clipped fill (`.kpi-bar-track`), fill uses semantic color; trust/collection progress is legible on both themes.
- **Charts**: dependency-free SVG (`LineChart`, `DonutChart`, `BarChart`, `Sparkline`); axis ticks in Indian compact units; donut legend shares are adjusted so displayed whole percentages sum to 100%; donut center equals the sum of segments and the card hides when there are no segments.
- **States**: every data view distinguishes loading (skeleton), empty (with message), and error (inline banner + Retry) states; on error, KPI tiles show `—` rather than `₹0`.
- **Dates**: inputs display explicit `dd/mm/yyyy` order (placeholder and formatting), not the browser's US-locale `mm/dd/yyyy`.

## Guardrails for changes
- Use tokens only: no new `!important`, no arbitrary pixel values where a token exists, no new static inline styles.
- Do not change API contracts, RBAC, props/signatures, or existing user-facing strings unless part of the stated fix.
- New strings must be added in English and Tamil together.
- Fixes must be verified at 1440×900, 1024×768, 768×1024 and 390×844 in light, dark, and Tamil+dark before commit.
- Stop and report (do not silently patch) money-logic or API-validation disagreements; backend is read-only for UI work.

## Token ownership
The token values above (primary `#004FCB`, Inter/Noto Sans Tamil, radius/spacing scales, EN+Tamil, light+dark) are fixed. Any suggestion to alter them is rejected. All other UI decisions should reuse the existing tokens and classes above.
