/**
 * FinancePro design tokens, ported from src/styles/designSystem.css.
 *
 * Tailwind v4 is CSS-first; this file is loaded through `@config` in
 * src/styles/tailwind.css. Values reference the existing CSS custom properties
 * so light/dark theming (driven by ThemeContext's `.dark` class) keeps working
 * with a single source of truth.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Surfaces
        main: 'var(--bg-main)',
        sidebar: 'var(--bg-sidebar)',
        card: 'var(--bg-card)',
        elevated: 'var(--bg-elevated)',
        chip: 'var(--bg-chip)',
        input: 'var(--bg-input)',
        sunken: 'var(--bg-sunken)',
        subtle: 'var(--bg-subtle)',

        // Brand / selection
        primary: {
          DEFAULT: 'var(--primary)',
          hover: 'var(--primary-hover)',
          tint: 'var(--primary-tint)',
          soft: 'var(--primary-soft)',
        },
        'on-primary': 'var(--on-primary)',
        accent: 'var(--accent-highlight)',
        selected: 'var(--selected-border)',

        // Text
        ink: 'var(--text-primary)',
        'ink-secondary': 'var(--text-secondary)',
        muted: 'var(--text-muted)',

        // Borders
        line: 'var(--border)',
        'line-inner': 'var(--border-inner)',
        'line-strong': 'var(--border-strong)',

        // Status
        success: {
          DEFAULT: 'var(--success)',
          tint: 'var(--success-tint)',
          soft: 'var(--success-soft)',
          border: 'var(--success-border)',
        },
        warning: {
          DEFAULT: 'var(--warning)',
          tint: 'var(--warning-tint)',
          soft: 'var(--warning-soft)',
          border: 'var(--warning-border)',
        },
        danger: {
          DEFAULT: 'var(--danger)',
          tint: 'var(--danger-tint)',
          soft: 'var(--danger-soft)',
          border: 'var(--danger-border)',
        },
        info: {
          DEFAULT: 'var(--info)',
          tint: 'var(--info-tint)',
          border: 'var(--info-border)',
        },
        'on-danger': 'var(--on-danger)',
        'on-success': 'var(--on-success)',

        // Money semantics
        money: {
          overdue: 'var(--money-overdue)',
          outstanding: 'var(--money-outstanding)',
          received: 'var(--money-received)',
          muted: 'var(--money-muted)',
        },

        // Floating/glass layers
        glass: {
          bg: 'var(--glass-bg)',
          border: 'var(--glass-border)',
          shadow: 'var(--glass-shadow)',
        },
        scrim: 'var(--scrim-bg)',
      },

      fontFamily: {
        sans: 'var(--font-sans)',
        tamil: ["'Noto Sans Tamil'", "'Inter'", 'system-ui', 'sans-serif'],
        mono: 'var(--mono)',
      },

      fontSize: {
        xs: 'var(--fs-xs)',
        sm: 'var(--fs-sm)',
        base: 'var(--fs-base)',
        md: 'var(--fs-md)',
        lg: 'var(--fs-lg)',
        xl: 'var(--fs-xl)',
        '2xl': 'var(--fs-2xl)',
        '3xl': 'var(--fs-3xl)',
        '4xl': 'var(--fs-4xl)',
        '5xl': 'var(--fs-5xl)',
      },

      lineHeight: {
        tight: 'var(--lh-tight)',
        snug: 'var(--lh-snug)',
        normal: 'var(--lh-normal)',
        relaxed: 'var(--lh-relaxed)',
      },

      letterSpacing: {
        tight: 'var(--tracking-tight)',
        normal: 'var(--tracking-normal)',
        wide: 'var(--tracking-wide)',
        wider: 'var(--tracking-wider)',
      },

      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        chip: 'var(--radius-chip)',
        DEFAULT: 'var(--radius)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        full: 'var(--radius-full)',
      },

      spacing: {
        1: 'var(--space-1)',
        2: 'var(--space-2)',
        3: 'var(--space-3)',
        4: 'var(--space-4)',
        5: 'var(--space-5)',
        6: 'var(--space-6)',
        8: 'var(--space-8)',
        10: 'var(--space-10)',
        12: 'var(--space-12)',
        sidebar: 'var(--sidebar-width)',
        'sidebar-collapsed': 'var(--sidebar-collapsed)',
        topbar: 'var(--topbar-height)',
      },

      boxShadow: {
        card: 'var(--shadow-card)',
        hover: 'var(--shadow-hover)',
        pop: 'var(--shadow-pop)',
        modal: 'var(--shadow-modal)',
        glass: 'var(--glass-shadow)',
        ring: 'var(--ring-focus)',
      },

      backdropBlur: {
        glass: '20px',
      },

      transitionTimingFunction: {
        fp: 'var(--ease)',
        'fp-out': 'var(--ease-out)',
      },

      transitionDuration: {
        'fp-fast': 'var(--dur-fast)',
        fp: 'var(--dur)',
        'fp-slow': 'var(--dur-slow)',
      },

      // Named extras for the app's existing breakpoints (Tailwind's sm/md/lg
      // defaults stay available; these make the legacy widths explicit).
      screens: {
        'fp-xs': '380px',
        'fp-phone': '480px',
        'fp-widephone': '560px',
        'fp-tablet': '900px',
        'fp-desktop': '1200px',
      },
    },
  },
  plugins: [],
};
