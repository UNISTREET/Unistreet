export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        hood: {
          green: 'rgb(var(--hood-green) / <alpha-value>)',
          greenBright: 'rgb(var(--hood-green-bright) / <alpha-value>)',
          greenDeep: 'rgb(var(--hood-green-deep) / <alpha-value>)',
          accent: 'rgb(var(--hood-accent) / <alpha-value>)',
          red: 'rgb(var(--hood-red) / <alpha-value>)',
          bg: 'rgb(var(--hood-bg) / <alpha-value>)',
          panel: 'rgb(var(--hood-panel) / <alpha-value>)',
          card: 'rgb(var(--hood-card) / <alpha-value>)',
          line: 'rgb(var(--hood-line) / <alpha-value>)',
          dim: 'rgb(var(--hood-dim) / <alpha-value>)',
          faint: 'rgb(var(--hood-faint) / <alpha-value>)',
          ink: 'rgb(var(--hood-ink) / <alpha-value>)',
          cream: 'rgb(var(--hood-cream) / <alpha-value>)',
        },
        up: 'rgb(var(--chart-up) / <alpha-value>)',
        down: 'rgb(var(--chart-down) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['"Inter"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
        display: ['"Playfair Display"', 'Georgia', '"Times New Roman"', 'serif'],
      },
      boxShadow: {
        glow: '0 0 24px rgba(196, 48, 43, 0.22)',
        glowSm: '0 0 12px rgba(196, 48, 43, 0.34)',
      },
      keyframes: {
        ticker: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        blink: {
          '0%, 49%': { opacity: '1' },
          '50%, 100%': { opacity: '0' },
        },
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(196,48,43,0.5)' },
          '50%': { boxShadow: '0 0 0 6px rgba(196,48,43,0)' },
        },
      },
      animation: {
        ticker: 'ticker 60s linear infinite',
        blink: 'blink 1.1s step-end infinite',
        pulseGlow: 'pulseGlow 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
