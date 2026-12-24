# The forge

Everything the player holds is made here: hard shapes written in Python (`shape.py`), made of stuffs (`stuff.py`: steel, gold, bronze,
leather, cord, wood, bone, stone, flint, ice, coal), baked into one small picture and written as a GLB with plain glTF materials
(`kit.py`). One file in `arms/` is one thing. The look is real materials in bright, vivid colours, with no black lines.

    python3 -m venv bpyenv && bpyenv/bin/pip install bpy==5.3.1 scipy pillow        # once
    bpyenv/bin/python -I frontend/scripts/art/forge/build.py everfrost /tmp/out --quick       # 10 s, half size, for the shape
    cd frontend && FILE=/tmp/out/arm-everfrost.glb POSES=:0:0,:0:35,:0:90,:0:180 WIDE=0.8 LOOK=0.5 \
        npm run draw -- scripts/art/sculpt/poses.ts --out /tmp/out/s.png

**`sheet.mjs` does not run today**, nor does `item-pictures.mjs`, which calls it: its page draws by WebGL, and the held materials are node materials
now (`src/render/valueFloor.ts`), which it cannot load. Whoever needs a new picture for the bag first moves it to `npm run draw`, as `../portraits/` does it.
See a weapon in the hand: `local-eyes.mjs --shots hand:Everfrost/240@0.25,hand:Everfrost/240@0.75`.

- **The contract:** metres, gripped at the origin, shaft along +Y, flat to +-Z, an axe's edge toward -X. Drop `--quick`, copy the file to
  `src/render/models/`: a crate weapon joins by its file's name (`src/render/heldItems.ts`).
- **Its small picture,** for the bag and the crates: `sheet.mjs --icons src/ui/arms src/render/models/arm-everfrost.glb`, 7 to 17 KB.
- **The crate** (`crate.glb`) stands on its origin facing +Z. The lid is the node `lid`, its pivot on the hinge: open it with
  `rotation.x = -angle`. Its seam, gem and inner light are white, for the game to tint by rarity. The crate panel shows it opening from
  two strips of frames: `sheet.mjs --film src/ui/arms src/render/models/crate.glb`.
- **Everything else in the bag** (potions, drops, relics, crowns, shields, armour, coins) is in `goods.py`, made only to be drawn:
  `node scripts/visual/item-pictures.mjs health-potion,emerald --python bpyenv/bin/python` puts `src/ui/arms/<slug>.webp`, 6 to 21 KB, and no
  model ships. `extras={'view': (yaw, pitch, roll)}` turns a thing to the camera. Use `gilt` there and not `gold`: seen this close, under
  this much blue sky, plain gold goes green.
- **The same things as they lie on the ground** (`src/render/models/drops.glb`, drawn by `src/drops/goods.ts`): `drops.py out.glb all --png /tmp/png`
  thins those models to about 800 triangles each, paints them on one picture and packs the file, 90 s. A new thing that monsters drop goes in
  its `NAMES`; until then it lies there as a bundle.
- **Kinds:** `paint` is baked; `ice` is see-through; `glow` and `veil` are light, solid and added. A part with a `node` named `shard-*`
  drifts in the hand. `extras={'light': 'breathe' | 'ember' | 'storm'}` moves the light (`src/render/heldLook.ts`).
- **Rarity is shape first:** black it out and it must still say what it is. Then light, then colour.
- **A texel is about 0.7 mm.** Nothing under 2 mm shows. Engrave with a stuff's `height`, zone a blade's ground edge with `shape.EDGE`.
- **Cost:** 80 to 530 KB a weapon, fetched only when it is first held. Triangles cost more than pixels: 2,000 to 6,000.
- **No free models beside ours:** each has its maker's style. And no rarity colour in an item's picture: the tile behind it says that.
- Light over 1 turns to pastel in the tone curve: keep a glow's strongest channel near 1 and let white hearts carry the bloom.
