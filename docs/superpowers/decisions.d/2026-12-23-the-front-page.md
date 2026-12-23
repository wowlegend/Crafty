# The front page on GitHub: a day in the game, filmed in it

2026-12-23. The README showed the old block world in three stills and told of four Aspects. It is made again from the running game.

- **Everything that moves is the game.** `scripts/visual/media.mjs` steps the game's own clock and reads its own canvas, so a film is smooth on a machine that
  draws one frame a second. What is filmed is `_shots.mjs`: a scene, a camera, a time of day. When the
  look changes, run it again and then `media-encode.mjs`. A cloud machine draws a film with its processor in a quarter of an hour, as good to the
  eye as a Mac's card does.
- **Films are AVIF, in a `<picture>`.** GitHub keeps `<source>` with its `media` and `type`, and serves AVIF as an image: seven seconds at 1600 pixels come to
  about a megabyte, where a GIF of it is twenty. It plays by itself, without a player's bar, and comes round with no cut. A JPG stands in for a reader who
  asked for less motion.
- **The page keeps the game's hours.** A light GitHub gets the village by day, a dark one the same path by night with something coming up it. A phone gets its own
  upright cut of both.
- **It mends as it is read.** The cracks between the parts go from grey to gold (`media-cracks.mjs`). Gold means mended here as in the game.
- **Few words.** A part is a film, a line above it and two or three under it. Keys are in a fold, and still come from `keyMap.ts`.
- **The link card is a frame of the game too** (`public/og-image.jpg`), and so is the picture for this repository's own card, which only its owner can put
  up: Settings, Social preview, `docs/media/social-preview.jpg`.
- **The three heroes stand there as friends' bodies** (`_shots.mjs heroes`): the game shows a player their own hero from behind only.
- **The list of files a visitor scrolls past is short.** What others made is named in `docs/licences`.
