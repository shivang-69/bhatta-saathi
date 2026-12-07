/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brick: '#A6451F',
        'brick-dark': '#8B3817',
        forest: '#14532D',
        cream: '#FBF7F1',
        ink: '#1F1B16',
        muted: '#6B6258',
        placeholder: '#8A8176',
        line: '#EDE5DA',
        accent: '#F4B860',
        danger: '#B42318',
      },
      borderRadius: {
        sm14: '14px',
        md18: '18px',
        lg24: '24px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(31,27,22,.05), 0 18px 48px rgba(31,27,22,.08)',
      },
      fontFamily: {
        sans: ['Inter', '"Noto Sans Devanagari"', 'system-ui', '"Segoe UI"', 'sans-serif'],
        devanagari: ['"Noto Sans Devanagari"', 'Inter', 'system-ui', '"Segoe UI"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
