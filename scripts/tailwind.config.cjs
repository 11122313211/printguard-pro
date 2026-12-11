module.exports = {
  content: [
    './index.html',
    './js/**/*.js',
    './modules/**/*.js'
  ],
  theme: {
    extend: {
      colors: {
        brandDark: '#0a0d14',
        brandSurface: '#f4f7fc',
        brandCard: '#ffffff',
        brandHover: '#e6ecf5',
        brandBorder: 'rgba(15, 23, 42, 0.10)',
        brandActiveBorder: 'rgba(8, 145, 178, 0.45)',
        cadCyan: '#0891b2',
        cadMagenta: '#db2777',
        cadYellow: '#a16207',
        cadBlack: '#020617',
        cadGreen: '#059669',
        cadGold: '#d97706',
        cadAccent: '#4f46e5'
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Cascadia Mono', 'Fira Code', 'Consolas', 'Menlo', 'monospace'],
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', 'sans-serif']
      }
    }
  },
  plugins: []
};
