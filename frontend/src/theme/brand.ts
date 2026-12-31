// The game's name and its public words. A line in a table says `{game}` (i18n/i18n.ts), code says BRAND.name, so the game is renamed here;
// what is read before any script runs says it by hand and changes with it: index.html, public/manifest.webmanifest,
// public/privacy.html, public/agents.md and agents/play.mjs, the README, GitHub's short description, and the pictures with it in them
// (scripts/assets/wordmark.py, og-image.jpg). The names under which things are kept (crafty_* in the browser's store, the
// caches, the address) are no part of it: a new one there loses what players saved.
export const BRAND = Object.freeze({
  name: 'The Last Fire',
  title: 'The Last Fire: an action RPG that opens from a link',
  pitch:
    'An action RPG in your browser. Mend a broken land in gold, win over its creatures, hold the night, ' +
    'and climb the giant asleep under its last island. Free, and friends join by link.',
  url: 'https://crafty.neondrop.gg/',
});
