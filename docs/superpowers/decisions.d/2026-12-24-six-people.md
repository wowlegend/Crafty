# Six people, not one face six times (2026-12-24)

The four neighbours and the two settlers stood on nearly the same head. A child looks at these faces first, so each is now somebody from ten steps:

- **Mara the Smith**, five and forty, the broadest: a square jaw, a nose broken once, bare arms, gauntlets to the elbow, a copper mane a teal rag barely holds.
- **Sister Wren**, the oldest and smallest, bent and round: a white bun with a sprig forgotten in it, steel spectacles, a mustard shawl.
- **Bram the Trader**, from the south, round as he is tall: three apples for cheeks and nose, a waxed moustache, a very wide hat.
- **Old Pike**, eighty, the tallest and thinnest: hollow cheeks, a beak of a nose, pale eyes, a beard to his belt.
- **The farm boy**, nineteen: ears, freckles, a stalk of grass in his grin, trousers too short already.
- **The homesteader**: a high teal headwrap, brass hoops, a face made for laughing.

How, for whoever makes the next one (`scripts/art/sculpt`):

- Start at the skull and the build, not the paint: MakeHuman's face shapes at 0.5 to 1.0, where they were at 0.2 to 0.4. `head`, `hands` and `stoop` of `Human`
  draw a head a tenth larger and bend a back with the face still up.
- **Arms hang** (`arms=34`). Cloth cut round arms held out has a web under each when they come down. Each garment is cut on `Human.short(...)`, whose arms end
  where its sleeves do; else a hand beside a hip cuts a hole in the skirt.
  A garment also moves with the body it was cut on: an apron must not go up with a hand that waves.
- What hangs before both legs is shared out across them (`both`). When each half followed its own leg, one step tore the weave in the middle.
- A waistcoat is dropped on the shirt without its sleeves (`Fall.only`), or it ends up outside the arms.
- `creased` works folds into elbows, cuffs and waist; `lifted` stands hair off the skull, so that it is a mass of its own and no cap; `rooted` and `edged` end it
  in roots and short fine hairs and not in a line.
- Hair mirrored the sky as a plain surface does, and red hair in the shade was blue (`render/bodyLight.ts`).
- New builds need their recorded moves fitted again: `scripts/art/motion/make.py folk`.
