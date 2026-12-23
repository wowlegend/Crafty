# 2026-12-23: every weapon forged, the crate, and small pictures

- **The other ten crate weapons and the crate** come from `scripts/art/forge`, like the first six. A crate weapon's model joins by its
  file's name. The whole set is 5 MB in 21 files, and a player fetches only what they hold.
- **The stone, iron and diamond swords and the wand are remade there too,** so what a new player starts with matches what the crates give.
  Their old sculpts are gone; the file names and the grip are the same.
- **The bag shows the thing itself.** `sheet.mjs --icons` draws a 256 px picture of each model in the game's own materials and light
  (7 to 17 KB), and `ItemIcon` shows it where there is one and the glyph where there is none. A real picture says "trident" or
  "hammer of cracked rock" at 40 px, which one glyph a kind could not.
- **Ice carries a little light of its own.** At midnight there is nothing bright to mirror, and Everfrost went black.
- **The crate opens on screen.** The panel plays fourteen frames of the model (`sheet.mjs --film`, 240 KB, fetched with the panel) rather
  than a second renderer over the first. The light inside is a strip of its own, used as a mask, so one set of frames shines in any rarity's
  colour. It stays warm until the reel stops: the crate never tells what it holds before the reel does.
- **A pair of knives is one in each fist,** and the left one takes every other cut: the right hand's stroke in a mirror, so there is one
  authored cut and both knives stay in frame at any window shape. The block in the left hand gives way to it; the hotbar still shows it.
- **Steel mirrors a hazed land.** The sky it reflects had bare warm earth below the horizon, and a blade turned that way read as brown iron.
- **A friend's hands hold the same models** (`render/HeldOutside.tsx`), hung on the hand bones. The painted swords knew four names, so a
  friend with a crate weapon was shown with a wand. The world has no environment light, so each of these materials is handed the held sky.
