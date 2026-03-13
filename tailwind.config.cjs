module.exports = {
  content: [
    './renderer/index.html',
    './renderer/src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      boxShadow: {
        soft: '0 14px 28px rgba(11, 43, 92, 0.12)',
      },
      colors: {
        ink: '#0b2b5c',
        mist: '#eef5ff',
      },
    },
  },
  plugins: [],
}
