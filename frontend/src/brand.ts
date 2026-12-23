import { UI } from './theme/tokens.ts';

// The game's public words and colours, for the tools that draw the icons (scripts/visual/make-icons.mjs). index.html's head, the
// manifest and GitHub's short description say the same words by hand: change them together.
export const BRAND = Object.freeze({
  name: 'Crafty',
  title: 'Crafty: an action RPG that opens from a link',
  pitch:
    'An action RPG in your browser. Mend a broken land in gold, win over its creatures, hold the night, ' +
    'and climb the giant asleep under its last island. Free, and friends join by link.',
  url: 'https://crafty-game.vercel.app/',
  ground: UI.color.panelInset,
  accent: UI.color.accent,
  accentDeep: UI.color.accentDeep,
  ink: UI.color.text,
  inkMuted: UI.color.textMuted,
  // Describes public/og-image.jpg; it changes whenever that card is re-shot.
  ogImageAlt: 'A hero in a red cloak cuts through three Husks in the grass, storm leaping from the blade. Behind them a village stands under a floating island and golden leaves, with the Crafty wordmark beside the fight.',
});

// `glyphRadius` is the radius, as a share of the icon size, of the circle that holds the corners of the
// glyph's ink box. A maskable icon must stay inside the safe zone, a centred circle of radius 0.4, because
// a launcher may mask away anything outside it (W3C Web Application Manifest, section 2.3).
export const MASKABLE_SAFE_RADIUS = 0.4;
export const ICONS = Object.freeze([
  Object.freeze({ file: 'apple-touch-icon.png', size: 180, purpose: 'apple', glyphRadius: 0.42 }),
  Object.freeze({ file: 'icon-192.png', size: 192, purpose: 'any', glyphRadius: 0.42 }),
  Object.freeze({ file: 'icon-512.png', size: 512, purpose: 'any', glyphRadius: 0.42 }),
  Object.freeze({ file: 'icon-maskable-512.png', size: 512, purpose: 'maskable', glyphRadius: 0.36 }),
]);
