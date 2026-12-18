/** @type {import('tailwindcss').Config} */
// Les couleurs sont des variables CSS (canaux RVB) définies dans src/index.css,
// avec une valeur pour le mode clair et une pour le mode sombre (identité Rawbank).
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;
const soft = (name, a) => `rgb(var(--c-${name}) / ${a})`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        night: { DEFAULT: v('night'), 950: v('night-950') },
        panel: { DEFAULT: v('panel'), raised: v('panel-raised'), line: v('panel-line') },
        primary: { DEFAULT: v('primary'), hover: v('primary-hover'), soft: soft('primary', 0.15), ink: v('primary-ink') },
        'on-primary': v('on-primary'),
        jarvis: { DEFAULT: v('jarvis'), soft: soft('jarvis', 0.12) },
        ok: { DEFAULT: v('ok'), soft: soft('ok', 0.12) },
        watch: { DEFAULT: v('watch'), soft: soft('watch', 0.12) },
        high: { DEFAULT: v('high'), soft: soft('high', 0.12) },
        critical: { DEFAULT: v('critical'), soft: soft('critical', 0.12), ink: v('critical-ink') },
        ink: { DEFAULT: v('ink'), muted: v('ink-muted'), faint: v('ink-faint') },
        graph: { signal: v('graph-signal'), edge: v('graph-edge'), 'edge-soft': v('graph-edge-soft'), glow: v('graph-glow') },
        brand: { grey: v('brand-grey') },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: 'var(--shadow-panel)',
      },
      keyframes: {
        pulseDot: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
      },
      animation: { 'pulse-dot': 'pulseDot 1.6s ease-in-out infinite' },
    },
  },
  plugins: [],
};
