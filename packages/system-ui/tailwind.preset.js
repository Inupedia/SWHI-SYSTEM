/**
 * InupediaOS / SWHI System Shared Tailwind Preset
 * Directly mirrors S01 (swhi-production-management) DESIGN.md semantic tokens.
 * Uses CSS color-mix with Tailwind <alpha-value> so opacity modifiers like
 * `border-border/70`, `bg-accent/70`, `ring-ring/15` work seamlessly in both
 * Light and Dark modes without RGB channel duplication.
 */
const alpha = (cssVar) =>
  `color-mix(in srgb, var(${cssVar}) calc(<alpha-value> * 100%), transparent)`;

export default {
  darkMode: ['class'],
  theme: {
    extend: {
      colors: {
        canvas: alpha('--canvas'),
        background: alpha('--background'),
        foreground: alpha('--foreground'),
        surface: alpha('--surface'),
        'surface-secondary': alpha('--surface-secondary'),
        card: {
          DEFAULT: alpha('--card'),
          foreground: alpha('--card-foreground'),
        },
        popover: {
          DEFAULT: alpha('--popover'),
          foreground: alpha('--popover-foreground'),
        },
        primary: {
          DEFAULT: alpha('--primary'),
          hover: alpha('--primary-hover'),
          foreground: alpha('--primary-foreground'),
        },
        secondary: {
          DEFAULT: alpha('--secondary'),
          foreground: alpha('--secondary-foreground'),
        },
        muted: {
          DEFAULT: alpha('--muted'),
          foreground: alpha('--muted-foreground'),
        },
        accent: {
          DEFAULT: alpha('--accent'),
          foreground: alpha('--accent-foreground'),
        },
        destructive: {
          DEFAULT: alpha('--destructive'),
          foreground: alpha('--destructive-foreground'),
        },
        border: alpha('--border'),
        input: alpha('--input'),
        ring: alpha('--ring'),
        success: {
          DEFAULT: alpha('--success'),
          soft: 'var(--success-soft)',
        },
        warning: {
          DEFAULT: alpha('--warning'),
          soft: 'var(--warning-soft)',
        },
        danger: {
          DEFAULT: alpha('--danger'),
          soft: 'var(--danger-soft)',
        },
        info: {
          DEFAULT: alpha('--info'),
          soft: 'var(--info-soft)',
        },
        neutral: {
          DEFAULT: alpha('--neutral'),
          soft: 'var(--neutral-soft)',
        },
        sidebar: {
          DEFAULT: alpha('--sidebar'),
          foreground: alpha('--sidebar-foreground'),
          primary: alpha('--sidebar-primary'),
          'primary-foreground': alpha('--sidebar-primary-foreground'),
          accent: alpha('--sidebar-accent'),
          'accent-foreground': alpha('--sidebar-accent-foreground'),
          border: alpha('--sidebar-border'),
          ring: alpha('--sidebar-ring'),
        },
      },
      borderRadius: {
        xs: '6px',
        sm: '8px',
        md: '10px',
        lg: '12px',
        xl: '16px',
        '2xl': '20px',
        '3xl': '24px',
      },
      boxShadow: {
        soft: 'var(--shadow-soft)',
        card: 'var(--shadow-card)',
        float: 'var(--shadow-float)',
        modal: 'var(--shadow-modal)',
      },
      fontFamily: {
        sans: ['var(--font-app)'],
        mono: ['var(--font-mono-app)'],
      },
    },
  },
};
