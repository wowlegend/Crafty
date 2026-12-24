# Grass goes on past its blades, paths have stones, and a near leaf has its own outline (2026-12-24)

Next to the picture that was picked, three things fell short.

- **Hills past the drawn blades were smooth plastic.** A meadow far off is tufts with dark between them, light through their
  tips, and a slope that never goes as dark as bare ground, since blades stand every way. `world/farSward.ts` adds those three to
  the near ground and to the far land alike. The tufts are read at two sizes chosen by distance, so there is always one the eye
  can make out and nothing pops. Their picture is drawn by the far land's worker (`farTextures.ts tuftTexture`) and shares one
  array with the forest's roof, because the far land may bind thirteen pictures and had thirteen.
- **Paths were dark strips with a hard edge.** The earth is warmer, stones of three sizes are worked out in the shader where they lie
  (`world/pebbles.ts`: no picture, sharp at any nearness, none finer than two points), and blades stand in over the edge.
- **Leaves near the eye were boxes.** The strip is full width there and the shader cuts it: lobed oak, five-pointed maple, toothed
  birch, with ribs and veins (`render/sward/leafShaders.ts`). Birch leaves are smaller and more near by, and larger afar.
