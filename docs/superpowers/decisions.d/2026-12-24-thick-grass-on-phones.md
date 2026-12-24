# Phones and medium get the thick grass too

Medium and high draw the meadow blade by blade on every device now; low keeps the painted patches.

- **What it costs.** On GitHub's M1, the card alone, at a phone's size at medium, over the painted grass (`card-parts.mjs --search '&grass=small'
  --screens phone --tiers med`): field 0.3 ms of 13.0, open meadow 1.1 of 11.5, jungle 1.6 of 11.7, village lane 1.0 of 13.3, a crowded night 1.2 of 15.0.
- **What it holds.** 33 MB at a phone's size: 16 of lists, since on a touch screen they are shorter (`SMALL` in `swardShaders.ts`; 24 elsewhere), and
  16 bytes a shaded point. A phone's view had at most 4,700 tufts, 18,000 blades a level, 12,000 twigs and 62,000 leaves in it in the five places
  measured; a thick wood asks for far more (`2026-12-24-a-thick-wood-in-leaf.md`). The world's packed pictures (`2026-12-24-world-pictures-packed.md`) free twice that.
- On a touch screen the high tier reaches as far as medium does, since the shorter lists hold no wider field; its blades are finer.
- **Not seen in Safari.** GitHub's Mac gives Safari no WebGPU card, on the Mac or in its iPhone simulator. So its first three pictures are watched: at any
  complaint from the card the grass goes for good and the painted patches stay (`Sward.clean`, `broke`). A shader that does not build never gets that far.
- **And if it brings the page down.** While its first pictures are drawn, and twenty seconds after, the page keeps a note of it (`firstTime.ts`). A page that
  the browser closed leaves the note behind, and that device has the painted grass for a week; a card lost in that time ends it for the visit. Forced
  faults, at the start and at a turned screen, left the painted meadow standing with every tree whole.
- **Not on the way to the first picture.** On a first visit its tufts, its programs and the twigs of the trees near by are asked for once the world has been
  seen (`crowns.due`), one lot after the other in the turns that bodies and models take (`utils/turns.ts`). Till then the painted meadow stands. This holds on
  computers too.
