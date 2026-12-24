# Phones and medium get the thick grass too

Medium and high draw the meadow blade by blade on every device now; low keeps the painted patches.

- **What it costs.** On GitHub's M1, the card alone, at a phone's size at medium: 0.3 to 1.6 ms more than the painted grass in a frame of
  11.5 to 15 ms, by day and in a crowded night (`card-parts.mjs --search '&grass=small' --screens phone --tiers med`).
- **What it holds.** On a touch screen the lists are shorter (`SMALL` in `swardShaders.ts`): 16 MB in place of 24. A phone's view had at
  most 4,700 tufts, 18,000 blades a level, 12,000 twigs and 62,000 leaves in it, so nothing is left out. The picture's own part is 16 bytes
  a shaded point. It goes in after the world's packed pictures (`2026-12-24-world-pictures-packed.md`), which free more than twice that.
- On a touch screen the high tier reaches as far as medium does, since the shorter lists hold no wider field; its blades are finer.
