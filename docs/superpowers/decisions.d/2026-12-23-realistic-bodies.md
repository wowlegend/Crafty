# Characters are realistic now: baked maps, real fur, no ink (2026-12-23)

Kevin: "can we do something about those black lines around the characters ? ... have everything look more realistic", then
"more vibrant bright colours", then "still a bit crunchy / blocky for the characters with rough edges". So the cast leaves the
toon ramp and the ink outline for physically lit bodies with smooth forms and fine detail in maps.

- **The detail comes from the same clay.** `scripts/art/sculpt/bake.py` puts each texel back on the sculpted surface and asks it
  for its normal, its paint and the relief of what it is made of (`matter.py`), so there is no high mesh to keep and nothing to
  download. MeshStandardMaterial with plain maps needs no shader of ours on either renderer; only the edge light and the hit
  flash have their node twin.
- **Fur is tufts in the body's own mesh** (`fur.py`), cut out by a strand picture on the same sheet: no extra draw, no shader.
- **One body is one draw.** Face, eyes and embers are in the one mesh; the far copy is a second index range on the same
  vertices, used past 20 m and always for the shadow. The load-time measurements said draws, not triangles, are what breaks a
  night of twenty monsters.
- **A blow is told by the edge light**, which had the outline to help it; without one it burns much stronger as the blow comes.
- The sky lights these bodies through one small painted sky (`render/skyLight.js`), dimmed by the clock, until the world has an
  environment of its own. Metal is black without it.
- The Silt Warden has its own body, its crust a part that comes off; the ox, the boar, the spider and the skitterling are new.
- The hands wear the same maps. What they mirror is the sky the weapons brought into the viewmodel (`render/heldLook.js`).
- **The Lost Pup's hounds are four bodies of one kind** (`cast/_storm.py`): what tells the ages apart at a glance is the build of
  the face, the coat darkening, and horns of lightning that bud, branch and spread. They are drawn by the same component as
  every other body, so a pat and a howl are clips (`joy`, `howl`) and not a shake of the whole model.
