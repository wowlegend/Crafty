# The forge

Everything the player holds is made here: hard shapes written in Python (`shape.py`), made of stuffs (`stuff.py`: steel, gold, bronze,
leather, cord, wood, bone, stone, ice, coal), baked into one small picture and written as a GLB with plain glTF materials
(`kit.py`). One file in `arms/` is one thing. The look is real materials in bright, vivid colours, with no black lines.

    python3 -m venv bpyenv && bpyenv/bin/pip install bpy==5.3.1 scipy pillow        # once
    bpyenv/bin/python -I frontend/scripts/art/forge/build.py everfrost /tmp/out --quick       # 10 s, half size, for the shape
    node frontend/scripts/art/forge/sheet.mjs /tmp/out/s.png --views front,turn,edge,back /tmp/out/arm-everfrost.glb       # 3 s

`sheet.mjs` draws with the game's own held materials, sky and tone curve; `--views hand` is the resting fist, `--look 0,0.09 --zoom 3` a
close look at a hilt, `--time 0.75` midnight. Then see it in the game: `local-eyes.mjs --shots hand:Everfrost/240@0.25,hand:Everfrost/240@0.75`.

- **The contract:** metres, gripped at the origin, shaft along +Y, flat to +-Z, an axe's edge toward -X. Drop `--quick`, copy the file to
  `src/render/models/`, add a line to `src/render/heldItems.js`.
- **Kinds:** `paint` is baked; `ice` is see-through; `glow` and `veil` are light, solid and added. A part with a `node` named `shard-*`
  drifts in the hand. `extras={'light': 'breathe' | 'ember' | 'storm'}` moves the light (`src/render/heldLook.js`).
- **Rarity is shape first:** black it out and it must still say what it is. Then light, then colour.
- **A texel is about 0.7 mm.** Nothing under 2 mm shows. Engrave with a stuff's `height`, zone a blade's ground edge with `shape.EDGE`.
- **Cost:** 150 to 430 KB a weapon, fetched only when it is first held. Triangles cost more than pixels: 2,000 to 6,000.
- Light over 1 turns to pastel in the tone curve: keep a glow's strongest channel near 1 and let white hearts carry the bloom.
