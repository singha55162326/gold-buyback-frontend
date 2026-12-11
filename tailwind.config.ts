import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

/**
 * Lao text needs a taller line-height than Latin defaults: the vowel and tone
 * marks stack above and below the baseline and clip at Tailwind's stock
 * leading. Every size below is paired with a line-height that clears them.
 */
const config: Config = {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-lao)', 'Noto Sans Lao', 'Phetsarath OT', 'system-ui', 'sans-serif'],
        serif: ['var(--font-serif-lao)', 'Noto Serif Lao', 'serif'],
        latin: ['var(--font-latin)', 'Cormorant Garamond', 'serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1.6' }],
        sm: ['0.875rem', { lineHeight: '1.7' }],
        base: ['1rem', { lineHeight: '1.8' }],
        lg: ['1.125rem', { lineHeight: '1.8' }],
        xl: ['1.25rem', { lineHeight: '1.7' }],
        '2xl': ['1.5rem', { lineHeight: '1.6' }],
        '3xl': ['1.875rem', { lineHeight: '1.5' }],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
        glass: '12px',
        panel: '14px',
      },
      colors: {
        /* ── shadcn/ui 60/30/10 Minimalist Clean tokens ── */
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',

        /* ── Navigation bar tokens (30% KPV Crimson) ── */
        nav: {
          DEFAULT: 'var(--nav-bg)',
          foreground: 'var(--nav-fg)',
          muted: 'var(--nav-muted)',
        },

        /* ── Backward-compatible semantic tokens ── */
        fg: 'var(--fg)',
        'fg-strong': 'var(--fg-strong)',
        line: 'var(--line)',
        surface: 'var(--surface-solid)',
        recessed: 'var(--recessed)',
        'gold-tint': 'var(--gold-tint)',
        success: 'var(--success)',
        warning: 'var(--warning)',
        danger: 'var(--danger)',
        info: 'var(--info)',
        'success-dot': 'var(--success-dot)',
        'warning-dot': 'var(--warning-dot)',
        'danger-dot': 'var(--danger-dot)',
        'info-dot': 'var(--info-dot)',

        /* ── 30% Rich KPV Crimson scale ── */
        brand: {
          50: '#fdf2f2',
          100: '#fbe2e3',
          200: '#f5c0c3',
          300: '#eb9398',
          400: '#dc5d65',
          500: '#c0323b',
          600: '#8C1C23',
          700: '#76161C',
          800: '#5E1217',
          900: '#450D11',
          950: '#2A0709',
        },

        /* ── 10% Refined Burnished Gold scale ── */
        gold: {
          DEFAULT: 'var(--gold)',
          bright: 'var(--gold-bright)',
          text: 'var(--gold-text)',
          light: 'var(--gold-light)',
          mid: 'var(--gold-mid)',
          50: '#fcf8ee',
          100: '#f8f1df',
          200: '#eeddb2',
          300: '#e2c47d',
          400: '#d4ab4e',
          500: '#c4962c',
          600: '#b68623',
          700: '#8c6414',
          800: '#6e4d12',
          900: '#543a0e',
        },
      },
      textColor: {
        /**
         * Keep legacy `text-muted` readable across existing pages (maps to muted-foreground)
         * while `bg-muted` uses the soft linen surface `hsl(var(--muted))`.
         */
        muted: {
          DEFAULT: 'hsl(var(--muted-foreground))',
          foreground: 'hsl(var(--muted-foreground))',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgb(38 30 25 / 0.04), 0 1px 3px rgb(38 30 25 / 0.03)',
        canvas: '0 1px 2px rgb(38 30 25 / 0.05), 0 4px 12px -4px rgb(38 30 25 / 0.06)',
        rail: 'inset -1px 0 0 rgb(230 221 208 / 0.6)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
