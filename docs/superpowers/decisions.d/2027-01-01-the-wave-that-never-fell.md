# The wave that never fell

From the village one saw hills, rocks and a mountain, and nothing of what had happened to this land. Now the water nearest the Hearth stands over the hills as a wave as high as a tower, turned to ice as it broke: it rose against the last
fire, and the fire's light met it. Where the light struck, its face is broken like a pane with gold in the cracks. A ship hangs in its face, still climbing, and the drops it threw stand in the air.

- **Where** (`world/standingWave.ts`, asked through `heightAt.ts` `waveOf`): the water within some 250 m of the Hearth that has the room, looks at the village and is seen from it. One in a world, at home alone: no other land (law.ts) has it.
- **It is no ground.** It is a model with its own shape as a collider, as the frozen waterfalls are, so no save changes for it and no land is cut. In a world from before, it stands only where no rock is in its way, and not at all where players
  built more than two blocks over its place. In a world made since (its seed says FROZEN), the rocks of the sea give way to it.
- **One draw** (`render/StandingWave.tsx`, `waveLook.ts`), 38,000 triangles from close by and 2,300 from the village, made off the page. The ice is not see-through: how thin it is stands in its corners, and the sun comes through by that.
- One can walk onto its ice from the shore, through the hall under its lip, and up its back to the crest, ninety metres over the water. No ship sails through it (`standingWaveHere.ts`). Nothing can be set down on it, or it would fall through to the bed and friends would not
  agree on whether the wave stands. Its rims go down to the bed, so nobody dives in under it; no wreck lies there; and the giant that walks the valley goes round it, behind the wave or between it and the village.
