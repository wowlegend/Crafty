import { UI } from './theme/tokens.js';

// The game's public words and colours, for the tools that draw the icons and the share card (scripts/visual/make-icons.mjs,
// media.mjs). index.html's head and the README say the same words by hand: change them together.
export const BRAND = Object.freeze({
  name: 'Crafty',
  title: 'Crafty: a voxel action-RPG in your browser',
  pitch:
    'A voxel action-RPG that runs in the browser, on desktop and iPad. Four Aspects, one frontier, ' +
    'and a dragon waiting at its far edge.',
  url: 'https://crafty-game.vercel.app/',
  ground: UI.color.panelInset,
  accent: UI.color.accent,
  accentDeep: UI.color.accentDeep,
  ink: UI.color.text,
  inkMuted: UI.color.textMuted,
  // Describes public/og-image.png; it changes whenever that card is re-shot.
  ogImageAlt: 'The Crafty wordmark over a golden-hour view of the Hearth from above: Bram the Trader\'s market stall and the brazier on the stone pad, snow-dusted forested hills, and a low sun over the trees.',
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
