/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        void: '#060609',
        panel: '#0C0C11',
        panel2: '#121218',
        line: 'rgba(255,255,255,0.09)',
        blood: '#D01F2E',
        ember: '#FF3B46',
        cobalt: '#2A4FE4',
        chrome: {
          50: '#F7F9FB',
          100: '#E6EAF0',
          200: '#C9CFDA',
          300: '#A9B1BF',
          400: '#8B93A3',
          500: '#6E7684'
        }
      },
      fontFamily: {
        display: ['Anton', 'Impact', 'sans-serif'],
        label: ['"Saira Condensed"', 'sans-serif'],
        mono: ['"Cascadia Mono"', 'Consolas', 'ui-monospace', 'monospace']
      },
      boxShadow: {
        chroma: '-1.5px 0 0 rgba(208,31,46,0.85), 1.5px 0 0 rgba(42,79,228,0.85)',
        'chroma-lg': '-2.5px 0 0 rgba(208,31,46,0.9), 2.5px 0 0 rgba(42,79,228,0.9)'
      }
    }
  },
  plugins: []
}
