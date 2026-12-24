// `vh` is the height a phone's browser would have with its bars away: with them there, the bottom of what is measured by it is
// under them. `dvh` is the height there is. Every stylesheet and every Tailwind class is written with the one and built with the other.
const heightThereIs = { postcssPlugin: 'height-there-is', Declaration(decl) { if (/\dvh\b/.test(decl.value)) decl.value = decl.value.replace(/(\d)vh\b/g, '$1dvh'); } };

module.exports = {
  plugins: [require('tailwindcss'), heightThereIs, require('autoprefixer')],
};
