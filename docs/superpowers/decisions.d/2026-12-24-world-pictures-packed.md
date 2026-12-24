# The world's own pictures are packed on the card too

The ground, the walls and stones, the leaves and bark, and the sheets of far trees went to the card as plain colour: 96 MB at
medium, about 190 at high. The compute shader that packs the models' pictures (`packPictures.ts`) now packs these as they
arrive, an array a few layers at a time, so they take a quarter. In one place at medium the whole game went from 296 to 225 MB.

- The leaves bring their own mips, because a plain average thins a leaf as it shrinks. The packer takes given steps and makes
  only the ones it is not given.
- Far trees are drawn into a target first and seen from it until the packed copy is back; then the target goes.
- Packed bytes are parked with the browser, not packed again when they are asked for: another card may pack to another format.
- A device that packs nothing (WebGL, no ASTC or BC7) keeps the plain pictures.
- Looked at side by side: leaves and bark at arm's length, ground, stones, far woods. Simulated loss is 30 to 45 dB.
