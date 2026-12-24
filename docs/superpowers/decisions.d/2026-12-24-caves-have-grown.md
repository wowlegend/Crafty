# Caves have grown (Dec 24)

A cave was a tunnel with one cliff photograph smeared round it, four planks and its ore. Now it has what a real one has: stone that hangs
and stands where water drips, pillars at the walls, fallen rock, roots at the mouth, glow-worms on the roof, still water on the low floor
of a room, and fungi that shine.

- **One generator, off the page** (`render/caves/grow.ts`, 0.1 to 0.2 s in a worker): every cave grows its own from its salt, over the same
  distance field the terrain worker carves it by. Nothing is downloaded. Placed models were not worth it: they would not meet a leaning roof.
- **Nothing of it is solid**, so what is great stands by a wall and what hangs over open floor ends over 2.7 m. A test holds it to that.
- **The light is baked in the corners**, as the land's is (`world/caves/light.ts`): no lamp, no shadow map. It is grown again when ore is won
  or rock is dug that something held on to.
- **The fungi are the terrain worker's too** (`world/caves/growth.ts`), which lights the rock by them. They are cool, and ore is warm: ore
  stays the thing to spot. A cave with diamond has violet ones.
- **The rock underground** is laid in soft beds from the cliff layer; the slanting slate the hills wear ran round a tunnel in swirls. Its
  floor is earth, not frost-split gravel.
- The timbers are logs now, in the same places (they were `CavesView.tsx` planks). Curtains of dripstone were tried and looked like paper.
