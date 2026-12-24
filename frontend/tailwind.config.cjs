// The names in src/theme/tokens.ts as Tailwind's classes. A colour is the --ui-* variable that theme/cssVars.ts writes at the start.
const { UI } = require('./src/theme/tokens.ts');
const { CSS_VAR_MAP } = require('./src/theme/cssVars.ts');

const { family, size, leading } = UI.type;
const each = (of, make) => Object.fromEntries(Object.entries(of).map(make));
const faces = (stack) => stack.split(', ').map((face) => face.replaceAll("'", ''));

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}', './index.html'],
  safelist: [{ pattern: /^text-rarity-[a-z]+$/ }], // read off an item, so no source file spells them out
  theme: {
    extend: {
      colors: each(CSS_VAR_MAP, ([name]) => [name.slice('--ui-'.length), `rgb(var(${name}) / <alpha-value>)`]),
      borderRadius: each(UI.radius, ([k, px]) => [k, `${px}px`]),
      fontFamily: { display: faces(family.display), body: faces(family.body) },
      fontSize: each(size, ([k, px]) => [k, [`${px}px`, { lineHeight: String(px < size.xl ? leading.snug : leading.tight) }]]),
      boxShadow: { 'elev-xl': '0 24px 80px -10px rgb(var(--ui-ink) / 0.9)' },
      zIndex: { modal: '300' },
      keyframes: { fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } } },
      animation: { 'fade-in': 'fadeIn 150ms ease-out' },
    },
  },
  plugins: [],
};
