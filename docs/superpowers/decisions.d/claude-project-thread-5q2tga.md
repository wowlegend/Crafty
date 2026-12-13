## 2026-12-13 (The look, V2: the Shadow Dragon as an authored model) — [KEVIN] "free tools, with scripted Blender as the main asset pipeline"

D+1. **The Shadow Dragon is an authored, rigged Blender model, and the fight drives its clips.** The boss was a torso
box, a head box, two wing slabs and six feature boxes (BossEntity.jsx). It is now `render/models/boss-dragon.glb` (364
KB, 5,088 vertices, 18 bones), built by `scripts/art/build-dragon.py` from the same block-and-bevel kit as the
characters: a segmented neck and tail, a horned head with an opening jaw, membrane wings skinned across two bones each,
four legs, painted vertex colour in three parts (body, face, the glowing throat and eyes). It carries thirteen clips at
24 fps: five loops (idle, walk, glide, flap, hover) and eight held moves (bite and breath windups and strikes, roar,
hit, stagger, death). `check-models.sh` rebuilds it byte for byte, which needed the kit's bevel order and the dragon's
triangulation made deterministic. This supersedes W3-B Unit 5's plan of a segmented voxel rig of about 40 instanced
boxes (W3B:dragon-unit5-rig): Kevin's direction of 2026-12-13 (items 599, 600) is a painted, authored look on three.js,
and the box rig was the old pixel-art direction. The fight's logic is untouched: `render/dragonPose.js` only reads
`bossCombat` (the move, its windup clock, its release, health, staggered and knockdown state) and picks a loop by speed
and climb with 0.4 s of hysteresis and a held clip scrubbed by the telegraph's own `windupRamp`, so the jaw opens as the
head's glow climbs and the bite snaps forward on release. `render/dragonInstance.js` plays loops and held clips in two
mixers, the held clip filtered to the bones it moves, so the dragon bites while its wings keep gliding; the held action
is stopped rather than weighted out, because three's mixer below full weight blends toward the rest pose. The box dragon
stays as the fallback while the model loads or if it fails. RSI: the first dragon build changed from run to run (Blender
iterates a set of edges by address, so the bevel and the triangulation came out in a different order under each hash
seed), and `check-models.sh` compared only the characters, so nothing would have noticed. Process fix: the kit sorts the
edges it bevels, the dragon fixes its face order, and `check-models.sh` rebuilds the dragon too, under the hash seed the
shell gives it. What a real GPU shows of it, and whether the fight runs no hotter, is a registry row
(REVIEW:v2:dragon-real-gpu-look).
