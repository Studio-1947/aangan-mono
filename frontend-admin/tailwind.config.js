/** @type {import('tailwindcss').Config} */

// Every colour is a CSS variable (src/index.css) so the console can switch between light and dark
// without a second set of classes. Values are "R G B" channels so Tailwind's /alpha modifiers
// (bg-flag/10, border-pine/40) keep working.
//
// Colour carries meaning here and nowhere else:
//   pine = success (live, paid, approved)   gold = warning (waiting, pending)
//   flag = danger (cancelled, rejected, delete)   info = neutral information
// Everything decorative (headings, active tabs, primary buttons) uses ink / primary, which are
// plain black and white.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      transitionTimingFunction: { glide: 'var(--glide)' },
      fontFamily: {
        // Same DM Sans as the website and the app (self-hosted, see src/index.css).
        display: ['"DM Sans Variable"', '"DM Sans"', 'system-ui', 'sans-serif'],
        body: ['"DM Sans Variable"', '"DM Sans"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans Variable"', '"DM Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        canvas: v('canvas'),
        surface: v('surface'),
        mist: v('mist'),
        ink: { DEFAULT: v('ink'), soft: v('ink-soft') },
        primary: { DEFAULT: v('primary'), fg: v('primary-fg') },
        line: v('line-rgb'),
        pine: { DEFAULT: v('ok'), dark: v('ok-text'), light: v('ok') },
        flag: { DEFAULT: v('bad'), dark: v('bad-text') },
        gold: { DEFAULT: v('warn'), dark: v('warn-text') },
        info: { DEFAULT: v('info'), dark: v('info-text') },
        chart: { 1: v('chart-1'), 2: v('chart-2') },
      },
    },
  },
  plugins: [],
}
