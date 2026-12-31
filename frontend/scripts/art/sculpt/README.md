# The sculpting bench

Every character in Crafty is clay modelled in code: soft signed-distance primitives melted together, skinned to bones, and
baked: a smooth body, with colour, relief and roughness in maps read from the same clay. One file in `cast/`
is one character. A person is not modelled from clay but stands on a real body: see "A person".

    python3 -m venv bpyenv && bpyenv/bin/pip install bpy==5.3.1 scipy pillow xatlas meshoptimizer      # once
    bpyenv/bin/python frontend/scripts/art/sculpt/build.py husk /tmp/out/husk.glb       # the clay alone, about 5 s: shape and moves
    bpyenv/bin/python frontend/scripts/art/sculpt/bake.py husk /tmp/out/husk.glb        # the game's own model, about a minute
    cd frontend && FILE=/tmp/out/husk.glb POSES=idle:0:0,idle:0:90,walk:0.35:60,windup:1:40,strike:0.2:40 \
        npm run draw -- scripts/art/sculpt/poses.ts --size 1800x700 --out /tmp/out/husk.png                # by the game's own renderer

`build-all.sh` has the sizes and triangles each model of the game is baked with. Bake one, look at it, then
pack its pictures: `../repack-models.py`. Only its clips changed? `reclip.py` puts them in the model in two seconds, with no bake. `poses.ts` says how to ask for a portrait, the night or the light copy the game draws past 20 m.

## The look: no black lines, real materials, smooth bodies, bright and vivid colours

- **Real stuff.** `MATTER` at the foot of a character's file says what each painted colour is made of: stone, metal, cloth,
  leather, skin, hair, fur, bone, bark, moss, coral, chitin... (`matter.py`: each is a relief in metres, a tint and a
  roughness). So paint flat, bright local colour, and give cloth and hide different colours even where they look alike.
  `grain(p)` says which way a coat lies, `FINE` which shells wear smaller detail (a short-haired face).
- **Fur is hair**: `fur.py` plants tufts on a skin, combed and cut out by a strand picture, in the body's own mesh.
  `cast/_wolf.py` is the worked example and the body of every hound.
- **Round where it is round.** No facets as a style; a crisp edge only where the thing has one (cut stone, a blade).
- **Silhouette first.** Black out the figure and it must still say who it is. Exaggerate the one or two ideas that make
  the character (a jaw, a hunch, a hat, a tail) and let everything else be quiet. Never symmetrical in pose or detail.
- **Big shapes, medium shapes, few small ones** (about 70/25/5). Limbs taper; nothing is a plain tube or a plain ball. Curves
  against straights.
- **Cloth is its own shell**, thicker than skin, with a hem that turns, a fold where it bunches, a cut or a trim.
- **Colour**: three or four main colours, one accent. Readable on green grass by day and at midnight: no body colour
  darker than about #3A3A44, and a clear value step between head, torso and legs. `mesh.paint` bakes contact shade, a warm
  crown, a cool foot and lighter worn edges, so paint flat local colours and let the light do its work. Use `shell.paint`
  for markings, blush, dirt, bellies.
- **Faces carry it.** Friendly folk: large dark oval eyes with a white glint (their own small shells), brows, a mouth with
  a mood, cheeks. Hostiles: lit eyes in `kind='glow'` shells, set in dark sockets.
- **Weight in the motion.** Anticipate, act fast, overshoot, settle. Hips lead, chest follows, head last. Everything
  breathes. Loose things (hair, cloth, tails, ears) hang on `rig.chain(..., spring=...)` joints: the game adds follow-through at
  run time, so do not key them.

## A person

- **Sculpted on a real body, at a real person's proportions** (`human.py`: MakeHuman's mesh, a dozen numbers for age, build and face).
  Modelled from balls and cones they read as toys, however well painted. The data (65 MB) is not in the repository: `CRAFTY_HUMAN` names it.
- **The three heroes stand on the same joints, `onto='hero'`,** whatever their build, so that one set of recorded moves fits all three; a fourth must too.
- **Clothes** are cut from the body's own skin and dropped by Blender's cloth (`drape.py`). The solver is not the same twice: keep the cache
  (`CRAFTY_DRAPES`) of a finished piece, or its folds change. **Belts** are pulled tight as a hull (`cast/_wear.py` Straps): cloth folds, leather bridges.
- **Hair** is locks walked along a flow (`hair.py`), both faces of each card with their own normals: a double-sided material lit the backs grey.
- A real man's arms are shorter than a clay one's: after a new body, look at the reach of its blows (`game/mobMoves.ts`).

## The contract with the game

- Metres, Y up, facing +Z, left hand at +X, feet at y = 0 in the source. `scale` and `lift` place it in the game.
- One root joint named `root`; the head joint is named `head` (the game turns it to look at things).
- One body is one mesh, one material, one draw, at most 41 joints: draws, not triangles, are what a night of twenty monsters
  is short of. bake.py joins every shell (`body`, `face`, and `glow`, which becomes an emissive map); only a guardian's `crust`
  is apart, because it comes off.
- Budget: about 16,000 triangles and 1K maps, 0.8 to 1.1 MB, for a monster or a neighbour; 26,000 and 2K for a guardian. The far
  copy (3,000) shares the vertices. A shell's `tris` is its share, not a count. Its `voxel` should be a third of its smallest
  feature.
- Clips (`rig.bake(rig, name, seconds, fn, loop)`); fn gets t from 0 to 1 and returns a Pose:
  - `idle` 3 to 5 s loop. `walk` loop, feet planted at `walkMps`. `run` loop for anything that chases, at `runMps`. Put both
    speeds in `Character.extras`; the game blends idle, walk and run by real ground speed, so a planted foot never slides.
  - Fighters: `windup` 0.5 s (the game scrubs it over the telegraph: end fully coiled), `strike` 0.5 to 0.6 s (the blow LANDS at
    the start: reach contact within the first 0.1 s, hold a beat, recover), `hit` 0.4 s (peak at 0.07 s), `death` 0.9 to 1.2 s (ends
    lying still, on the ground, never through it).
  - Folk may also have `wave` 1.6 s and `work` (a loop of their trade).
  - The first frame of `strike` is the last of `windup`; `hit` starts and ends on idle's first frame.

## Moves you need not key

A body on two legs or four moves by recordings (`../motion/`): a line in `../motion/moves/<body>.py` cuts a move out of one, and `make.py` fits it to the
baked model's joints and packs it into `src/motion/packs/<model>.bin`. Such a body brings no clips of its own: what a player never sees played is only fetched for nothing.

## How to work

Build, look, name the three worst things, fix them, look again. Look from all four sides, at a portrait distance, at 12 m
(`WIDE=8`), at night, and at every clip at four or more times. Six rounds is normal. Common faults: features too small to read at
10 m; symmetrical dead poses; arms melting into the torso (keep them separate shells, or in an A-pose); thin shells torn by
too large a voxel; a surface that dents where two joints disagree (raise `soft`); feet through the floor; a hand inside the hip.

`cast/husk.py` is the worked example of a person, `cast/_wolf.py` of a beast. People share `human.py`, `cast/_people.py` and `cast/_wear.py` (villagers `cast/_village.py`
too), four-legged ones `cast/_beast.py`. A helper that only one character needs stays in its file.
