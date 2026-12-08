module.exports = {
  content: ['./src/**/*.{html,js,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter Var', 'Inter', 'system-ui'],
      },
    },
  },
  plugins: [require('@tailwindcss/forms')],
}
