# What flies about when something happens

Sparks were one shader of additive squares, 7 cm wide and the same for a spell, a fuse, a kill and a block set down. A broken block was
eight cubes, each a body in the physics world, the only ones there. Ground a comet left burning was a flat ring with a black disc under it,
and the thread a creature is taken in by was a plain tube.

- `src/scatter/` draws all of it, in two draws: light and dust are quads (`drops/light.ts`), the pieces of what broke are one stone,
  instanced and stretched. A lazy chunk; with nothing in the air it draws nothing and costs nothing.
- Each element flies its own way: embers that rise and flicker, frost that falls and glints over a cold mist, crooked bolts, motes that wind
  upward. A plain blow is a few warm sparks and dust.
- A block falls into what it is made of (`scatter/stuff.ts`): crumbs, stones, splinters, leaves that sway down, shards, ore among grey
  stone. No piece has a body: it asks for the ground only when it comes to it.
- Setting a block down, landing and running over sand, snow or dirt raise that ground's own dust.
- `triggerGPUSparks` keeps its name: twenty places call it.
- With no dynamic body left in the world, the tests that kept the player's rays off the cubes went with them.
- Water thrown up, by feet, a fall or a fish, is drops and spray from the same place, in both renderers.
