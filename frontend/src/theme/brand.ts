// The game's public words and colours. index.html's head, the manifest and GitHub's short description say the same words by hand:
// change them together.
export const BRAND = Object.freeze({
  name: 'Crafty',
  title: 'Crafty: an action RPG that opens from a link',
  pitch:
    'An action RPG in your browser. Mend a broken land in gold, win over its creatures, hold the night, ' +
    'and climb the giant asleep under its last island. Free, and friends join by link.',
  url: 'https://crafty-game.vercel.app/',
  // Describes public/og-image.jpg; it changes whenever that card is re-shot.
  ogImageAlt: 'A hero in a red cloak cuts into two Husks in deep grass, storm leaping from the blade. Behind them a village stands under a floating island and golden leaves, with the Crafty wordmark beside the fight.',
});
