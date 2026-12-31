# Great herds on the open land (Dec 31)

The open land was still: birds rose from the grass and a cow or two stood about. Now a herd grazes there: wild horses on the plains and meadows, antelopes with
horns like a lyre on the savanna, oryx in the dry lands, caribou in the snow. They lift their heads at whoever comes, run as one, part round who stands in their
way, and now and then run past for the joy of it. Every world has one within 230 m of the village, so that whoever sets out for the first time meets it.

- `world/herds.ts` is their mind: one leader who keeps off water, steep ground and the village, and a place behind it for each. PURE and tested. A page has its
  own, as it has its own birds (`world/birds.ts`): nothing of it is worth anything, so friends need not agree on it, and no blow finds them.
- `render/herdShape.ts` models a breed from some rings along its back, neck and legs, twice: 1,300 to 1,700 triangles near by and a third of that from 26 m (a
  phone) or 60 m (a strong card).
- `render/herdMaterial.ts` turns the joints on the card by the stride each beast is in. A foot that is down goes back as fast as the beast goes on, so none slides.
  A page writes 24 numbers a beast a frame, 34 of them on a phone and 72 on a strong card, and asks for the ground under a third of them.
- One herd is there at a time. Two draws, one program, and the same again for their shadows.
