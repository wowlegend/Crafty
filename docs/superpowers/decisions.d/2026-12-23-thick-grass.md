# Grass and leaves by the blade, chosen by the card itself

The high tier's grass and near leaves on a machine with a mouse; phones, tablets and the tiers below keep the painted patches and the twigs on cards until this fits them, and then
those go (`grassPatch`, `grassNodeMaterial`). `?grass=thick` shows it on every tier, `?grass=plain` on none.

- **What it is** (`frontend/src/render/sward/`). Tufts that grew in Blender (`tufts.bin`, fourteen of them, up to 800 blades each) stand
  where the cover map says grass grows; twigs of trees and bushes carry leaves of their own. Each frame the card picks the tufts and
  twigs in view, how many blades or leaves each needs at its distance, and of those only the ones that the last pictures showed, with an
  eighth of the hidden ones in turn. They are drawn into a small picture of colour and lie; one triangle in the world's own pass then
  lights them once a pixel, with the game's own lights, shadows and fog.
- **Why not more instances of what we had.** Thirty times the blades as plain instances is thirty times the work, most of it on blades
  behind other blades. Drawn from what was seen, the work follows the pixels, not the meadow.
- **Tried and dropped, so nobody tries it again:** grass as shells or as splats (blurs at the feet), hiding blades by the angle they are
  seen from (whole tufts wink), keeping what was seen for longer (costs, shows nothing), blades bent as straight levers (giant hooks
  before the lens; they bend in arcs that keep their length now).
- **The script does nothing for a blade:** near trees and bushes are told once and again only when one comes or goes.
- **To price it:** `play-perf.mjs --only grass` takes it, the old grass and none in turn within one page, then each part nine times over.
- **What it holds:** 24 MB of lists and 16 bytes a shaded point: some 45 MB on a phone at high, 70 on a big laptop. An iPhone's browser closes a page that
  holds too much, and the game was near that line, so touch screens keep the painted grass until there is room.
- **It takes over only once it is on the screen:** its shaders build off the page, and until its first picture is drawn the patches and the leaves on cards stay.
