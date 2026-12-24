# The sculpting bench

Every character in Crafty is clay modelled in code: soft signed-distance primitives melted together, skinned to bones, and
baked: a smooth body, with colour, relief and roughness in maps read from the same clay. One file in `cast/`
is one character. A person is not modelled from clay but stands on a real body: see "A person".

    python3 -m venv bpyenv && bpyenv/bin/pip install bpy==5.3.1 scipy pillow xatlas meshoptimizer      # once
    bpyenv/bin/python frontend/scripts/art/sculpt/build.py husk /tmp/out/husk.glb       # the clay alone, about 5 s: shape and moves
    bpyenv/bin/python frontend/scripts/art/sculpt/bake.py husk /tmp/out/husk.glb        # the game's own model, about a minute
    node frontend/scripts/art/sculpt/preview.mjs /tmp/out/husk.png --look 0.4 --dist 4.2 \
        /tmp/out/husk.glb "/tmp/out/husk.glb@walk:0.1:60,@walk:0.35:60,@windup:1:40,@strike:0.2:40"

`preview.mjs` lights a baked GLB with a sun and a sky, and draws the clay alone in the old toon. `--far` is the light copy
the game draws past 20 m and into the shadow map. A bare file draws four sides; `@clip:t:yaw`
draws one pose (yaw 0 looks at the face, 90 at its left side). `--night` is midnight's light. `--dist 1.6 --look 1.0`
is a portrait. Heights in the preview are the game's: feet at `lift` (-0.6 for a mob, -0.5 for a hub NPC).

## The look (Kevin, 2026-12-23: no black lines, real materials, smooth bodies, bright and vivid colours)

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

`borrow.py` puts a ready-made move on any body with folk_rig's joints, in a quarter of a second: 249 human moves (climb, swim,
glide, fish, ride, dodge, rope swing, sword combos, bow, zombie walks) from Mesh2Motion, whose motion is CC0. Clone it once:
`git clone --depth 1 https://github.com/Mesh2Motion/mesh2motion-app /tmp/m2m`.

    fn, seconds, about = borrow(r, '/tmp/m2m/static/assets/human/animations/fishing-cast.glb')
    clips.append(bake(r, 'cast_line', seconds, fn))            # about['mps'] is the speed a walk's feet mean

For a body that is not a person, stand the sculpture on the library's own skeleton and replay its clips as they are:

    r = library_rig('/tmp/m2m/static/assets/dragon/skeleton.glb')   # 99 joints; also spider, snake, shark, bird, horse, fox, kaiju
    fn, seconds = replay(r, '/tmp/m2m/static/assets/dragon/animations/fire-breath.glb')

A borrowed move is a middle: `strike` still has to land in its first tenth of a second and `windup` to end coiled, so cut the
clip (`lambda t: fn(a + (b - a) * t)`) or add keys on the Pose it returns. A long skirt needs its own joints before it runs.

## How to work

Build, look, name the three worst things, fix them, look again. Look from all four sides, at a portrait distance, at 12 m
(`--dist 14`), at night, and at every clip at four or more times. Six rounds is normal. Common faults: features too small to read at
10 m; symmetrical dead poses; arms melting into the torso (keep them separate shells, or in an A-pose); thin shells torn by
too large a voxel; a surface that dents where two joints disagree (raise `soft`); feet through the floor; a hand inside the hip.

`cast/husk.py` is the worked example, `cast/_folk.py` the shared two-legged body. A helper that only one character needs
stays in its file.
