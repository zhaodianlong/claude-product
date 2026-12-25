/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#2B1B24',
          soft: '#5F4B55',
          faint: '#8C7B84',
        },
        canvas: '#F6F3F4',
        surface: '#FFFFFF',
        line: '#ECE4E8',
        'line-soft': '#F3EDF0',
        brand: {
          50: '#FFF4F6',
          100: '#FEE3E8',
          200: '#FEC6D2',
          300: '#FDA3B7',
          400: '#FC7B9D',
          500: '#F75588',
          600: '#D3316A',
          700: '#AC2856',
          800: '#861F43',
          900: '#631730',
        },
        success: { DEFAULT: '#17875C', soft: '#DDF5E9' },
        warning: { DEFAULT: '#9A6400', soft: '#FFF3D1' },
        danger: { DEFAULT: '#D93A45', soft: '#FDE8E9' },
        info: { DEFAULT: '#2563A8', soft: '#E3EEFB' },
      },
      fontFamily: {
        sans: [
          '"Inter Variable"',
          'Inter',
          '"PingFang SC"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(43, 27, 36, 0.04), 0 8px 24px rgba(43, 27, 36, 0.05)',
        pop: '0 16px 48px rgba(43, 27, 36, 0.18)',
      },
      borderRadius: {
        xl: '14px',
        '2xl': '18px',
      },
    },
  },
  plugins: [],
}
