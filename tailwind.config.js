/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#090a0c',
          900: '#0e1013',
          850: '#13161a',
          800: '#181c21',
          750: '#1e2329',
          700: '#272d35',
        },
        line: '#2a3038',
        muted: '#8b949e',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,0,0,.3), 0 12px 32px -18px rgba(0,0,0,.9)',
        glow: '0 0 0 1px rgba(16,185,129,.18), 0 18px 50px -24px rgba(16,185,129,.35)',
      },
      keyframes: {
        rise: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fade: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(.97)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        rise: 'rise .4s ease-out both',
        fade: 'fade .25s ease-out both',
        scaleIn: 'scaleIn .2s ease-out both',
      },
    },
  },
  plugins: [],
}
