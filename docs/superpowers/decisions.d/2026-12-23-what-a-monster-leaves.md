# What a monster leaves

Experience, coins, drops and the marks of a death were the first game's: yellow polyhedra for XP, two-colour octahedra under a
translucent cone and a ball for every drop whatever it was, a flat ring and a ball of light at a death, "+8 XP" in the air for each
orb. All of it is gone (`render/pickupVfx.tsx`, `render/deathVfx.tsx`, `game/lootJuice.ts`, the coins of `night/spoilsViews.tsx`).

Now `frontend/src/drops/`:

- **Experience is light.** Wisps are drawn out of the body, wherever the blow has thrown it, hang half a second, curl, and rush into the
  hero with a tail, a soft bell each, a step higher each. The gold is the mended world's, because experience is magic.
- **A drop is the thing itself.** The bag's own models (`scripts/art/forge/goods.py`) thinned to about 780 triangles and painted on one
  picture: 27 things, 646 KB, fetched four seconds into play and never at the start. Until it is here a drop is a spark of light.
- **Rarity is how much is made of it** (`look.ts`). Common and uncommon only glint. From rare on it falls with a trail, a chord sounds,
  and it stands in a light of its own colour, taller the rarer: 3 m to 14 m.
- **Coins are coins.** A kill's few coins are thrown out and picked up, and no longer appear in the purse with a number over the body.
- **The first fight's crate** is a real crate now, the lord's own (`night/spoils.ts dropCrate`): it lies until it is walked over.

One draw for all that is light and one for each kind of thing that is out, laid out each frame by one function. It takes about 0.1 ms
of a frame with six kills and six drops in the air. It asks two of the game's pooled lights, so wisps light the grass at night.

Given up: a drop casts no shadow (they made the sun's shadow map draw again every frame for as long as anything lay on the ground),
and the numbers over a pickup (the belt already adds the XP up).
