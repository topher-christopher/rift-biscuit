/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Deep matte charcoal base. No pure black, no pure white.
        ink: {
          950: '#0c0d0f',
          900: '#111315',
          850: '#16191b',
          800: '#1c1f22',
          750: '#22262a',
          700: '#2c3135',
          600: '#3c4247',
        },
        // Tier "series" colors for the Doneness Gauge, mood bar and share cards.
        // Validated as a categorical set on #16191b (CVD + normal-vision separation pass);
        // deliberately muted, so every use also carries a glyph and a label.
        tier: {
          golden: '#7fc49f',
          warm: '#c98446',
          baking: '#7c8fa3',
        },
        // Cornflower blue accent — the "fearful = good for buyers" mood and the tax clock. Not a tier.
        cornflower: {
          100: '#e4ebfd',
          200: '#c6d6fb',
          300: '#a8c1f8',
          400: '#8aaef5',
          500: '#6d90d6',
          600: '#5272b0',
          700: '#3b5487',
          800: '#29395c',
          900: '#19223a',
        },
        // Primary actions — warm biscuit / champagne
        frost: {
          100: '#f7f1dc',
          200: '#eee3bd',
          300: '#e1d197',
          400: '#cdb976',
          500: '#a8975c',
          600: '#7f7246',
          700: '#5a5133',
          800: '#3a3524',
          900: '#24211a',
        },
        ice: {
          200: '#d7e9ec',
          300: '#b9d6dc',
        },
        // GOLDEN_BISCUIT — toasted emerald / sage (with gold glyph)
        sage: {
          100: '#e3ede2',
          200: '#c9dcc7',
          300: '#a9c6a6',
          400: '#8bb088',
          500: '#6f966d',
          600: '#577956',
          700: '#3f5a3f',
          800: '#2b3e2c',
          900: '#1c291d',
        },
        // WARM_BISCUIT — soft amber / honey
        honey: {
          100: '#f6ead2',
          200: '#ecd6a8',
          300: '#e0bf7e',
          400: '#cfa75e',
          500: '#b48c45',
          600: '#8f6d35',
          700: '#6a5028',
          800: '#46361c',
          900: '#2b2214',
        },
        // STILL_BAKING — cool slate / mist. Never red.
        mist: {
          100: '#e4e9ed',
          200: '#c8d1d8',
          300: '#a7b4be',
          400: '#8796a2',
          500: '#6b7a86',
          600: '#55626c',
          700: '#3f4951',
          800: '#2c343a',
          900: '#1d2328',
        },
        // Body text inks
        paper: {
          50: '#eef1ef',
          100: '#dfe4e1',
          200: '#c3cbc7',
          300: '#a3ada8',
          400: '#86918c',
          500: '#6c7672',
        },
      },
      fontFamily: {
        sans: [
          'ui-sans-serif',
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};
