/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: { DEFAULT: '#07111F', 950: '#050C17' },
        panel: { DEFAULT: '#101E30', raised: '#152740', line: '#1E3350' },
        primary: { DEFAULT: '#2563EB', hover: '#1D4ED8', soft: '#2563EB26' },
        jarvis: { DEFAULT: '#22D3EE', soft: '#22D3EE1F' },
        ok: { DEFAULT: '#22C55E', soft: '#22C55E1F' },
        watch: { DEFAULT: '#EAB308', soft: '#EAB3081F' },
        high: { DEFAULT: '#F97316', soft: '#F973161F' },
        critical: { DEFAULT: '#EF4444', soft: '#EF44441F' },
        ink: { DEFAULT: '#F8FAFC', muted: '#94A3B8', faint: '#64748B' },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(148,163,184,0.06) inset, 0 8px 24px -12px rgba(0,0,0,0.6)',
      },
      keyframes: {
        pulseDot: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
      },
      animation: { 'pulse-dot': 'pulseDot 1.6s ease-in-out infinite' },
    },
  },
  plugins: [],
};
