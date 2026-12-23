# The ship

The player's pirate sloop, written in numbers: no modelling program, a rebuild in half a minute.

    python3 frontend/scripts/art/ship/textures.py <texture library>/textures frontend/src/ship/textures   # numpy, pillow; 3 s
    node frontend/scripts/art/ship/build.mjs                                                              # 20 s; --no-ao for 1 s
    node frontend/scripts/art/ship/sheet.mjs /tmp/ship.png --shots helm,front,stern,wheel --time 0.25     # 5 s, --renderer webgpu

`sheet.mjs` draws the game's own `shipModel.js` in the game's daylight; its shots are at the top of `sheetPage.js`, or give `--eye x,y,z
--at x,y,z --fov 40`, `--look '{"set":0}'`, `--time 0.75` for midnight.

- **The contract** is `src/ship/shipShape.ts` (decks, rail, steps, wheel, gun) and `src/ship/shipRig.ts` (spars, sails, what stands on
  her decks). Change a number there and rebuild: the walking, the steering and the model read the same one. `shipBody.test.js` holds the
  deck you see to the deck you walk.
- **Colours** are `palette.json`, all of them. Run both scripts after a change.
- **One material** draws all that is solid: `textures.py` writes a sheet of rows (six planks, beam, paint, rope, iron, gold), each near
  white; `kit.mjs` lays every face on a row and tints it by vertex colour, with the shade of the sky it sees baked in. So a new part
  costs triangles and no draw call. The glass is a second material, the four cloths a third.
- **Files:** `hull.mjs` her skin as one formula, `ship.mjs` every part, `kit.mjs` boxes, turned work, ropes, mouldings, plates and clay
  with smooth normals, `pack.mjs` the shade and the GLB (meshopt-packed; its colours are square roots, `shipModel.js` undoes both), which
  `../maps/` uses too.
  Rays and packing use three-mesh-bvh and meshoptimizer, which come with drei and three's types.
- **The sails** are not in the file: `src/ship/sailCloth.ts` moves them each frame. Their picture is `sails-color.webp`, a box each (`BOX`);
  `src/ship/sailClothPicture.ts` paints five more suits, and a ghost's rags, from it in memory.
- `AUDIT=1 node .../build.mjs` counts triangles by part.
