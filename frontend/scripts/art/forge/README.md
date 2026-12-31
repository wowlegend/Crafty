# The forge

Everything the player holds is made here: hard shapes written in Python (`shape.py`), made of stuffs (`stuff.py`: steel, gold, bronze,
leather, cord, wood, bone, stone, flint, ice, coal), baked into one small picture and written as a GLB with plain glTF materials
(`kit.py`). One file in `arms/` is one thing. The look is real materials in bright, vivid colours, with no black lines.

    python3 -m venv bpyenv && bpyenv/bin/pip install bpy==5.3.1 scipy pillow        # once
    bpyenv/bin/python -I frontend/scripts/art/forge/build.py everfrost /tmp/out --quick       # 10 s, half size, for the shape
    cd frontend && FILE=/tmp/out/arm-everfrost.glb POSES=:0:0,:0:35,:0:90,:0:180 WIDE=0.8 LOOK=0.5 \
        npm run draw -- scripts/art/sculpt/poses.ts --out /tmp/out/s.png

See a weapon in the hand: `local-eyes.mjs --shots hand:Everfrost/240@0.25,hand:Everfrost/240@0.75`.

- **The contract:** metres, gripped at the origin, shaft along +Y, flat to +-Z, an axe's edge toward -X. Drop `--quick`, copy the file to
  `src/render/models/`: a crate weapon joins by its file's name (`src/render/heldItems.ts`).
- **A new picture for the bag or the crates** (`src/ui/arms/<slug>.webp`, 256 px, on nothing): a scene file with the model slantwise in it, drawn by
  `npm run draw` over black and over white and cut out as `../portraits/creatures.tsx` and `make.py` do it. No script draws one by itself.
- **The crate** (`crate.glb`) stands on its origin facing +Z. The lid is the node `lid`, its pivot on the hinge: open it with
  `rotation.x = -angle`. Its seam, gem and inner light are white, for the game to tint by rarity. The crate panel shows it opening from
  two strips of 14 frames, `src/ui/arms/crate-film.webp` and its light alone, `crate-light.webp`.
- **A chest of the place it came from** (`crate-sea.glb`, `crate-storm.glb`, `crate-lord.glb`, `crate-bite.glb`; arms/crate_sea.py and so on): the same crate in stuffs of its own,
  with what the place left on it. `build.py crate-sea /tmp/out`, then `node squeeze.mjs /tmp/out/crate-sea.glb` into `src/render/models/`. `night/spoils.ts` says which falls where, and `night/crateBites.ts` what the one that bites (`crate-bite.glb`) does when it is hit.
- **What a lord of the night carries** (`lord-gear.glb`, arms/lord_gear.py; `src/night/lords/carved.ts` moves it): a stone king's face in nine pieces, shards of a mirror, a broken sun, a claw, a dark lantern, clods.
  `lord-mask.glb` (arms/lord_mask.py) is a laughing mask and the jar the fire is drunk into.
  `build.py lord-gear /tmp/out` takes four minutes, then `squeeze.mjs` as for a chest.
- **What a rank wears** (`rank-gear.glb`, arms/rank_gear.py; `src/render/rankPieces.ts` says where): a captain's burnt banner, horns of live coal, the blood moon's crystal.
  `rank-trait.glb` (arms/rank_trait.py; `src/render/TraitLook.tsx`) is what one with an answer of its own bears: a gate, a great blade, burning quills, a seed in roots.
- **Everything else in the bag** (potions, drops, relics, crowns, shields, armour, coins) is in `goods.py`, made only to be drawn:
  `bpyenv/bin/python frontend/scripts/art/forge/goods.py health-potion,emerald /tmp/goods` writes the models, and none of them ships. `extras={'view': (yaw, pitch, roll)}` turns a thing to the camera. Use `gilt` there and not `gold`: seen this close, under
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
