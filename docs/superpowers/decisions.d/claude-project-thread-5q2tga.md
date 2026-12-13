## 2026-12-13 (The look, V2: authored characters) — [KEVIN] "Graphics, visual beauty, UI, anything visual is top most important"

D+1. **V2 starts: the four hub NPCs are drawn as authored, rigged, animated models, built in the repo with Blender.**
     The look's roadmap (item 599) gives V2 authored glTF characters from CC0 packs or models made in the repo. The
     CC0 sites (Kenney, Quaternius, Poly Pizza) are not reachable from the cloud sessions that do this work, and the npm
     packages that repack such models are small, young and of unverified provenance, so the models are made here:
     **Blender 5.3 runs headless as its Python module** (the `bpy` wheel from PyPI, installed in a throwaway venv; no
     GPU needed: Cycles renders a preview on the CPU in seconds). `frontend/scripts/art/build-hub-npc.py` builds the
     model from code: soft-voxel blocks (bevelled, three segments) with painted vertex colour (a light top, a cool
     foot, a warm crown, sRGB converted to linear), skinned rigidly to an eight-bone rig, with two looping clips
     (`idle` 4 s: a breath, a slow look left and right; `walk` 1 s: a two-step stride), and exports one GLB with no
     material for each hub NPC (`frontend/src/render/models/hub-<role>.glb`, 230 to 270 KB and under 4,000 vertices
     each; the build is byte-deterministic). One rig and one pair of clips serve all four; each has its own build:
     Mara the Smith (apron, hammer, braid), Bram the Trader (stout, green waistcoat, broad hat, beard, coin purse),
     Old Pike the Warden (moss cloak with its hood down, long grey beard, a pike taller than he is) and Sister Wren
     (dusty-blue robe to the ankle, cream apron, white headscarf, a satchel of herbs).
     Blender is an authoring tool, not a dependency: CI never runs it, and the GLB is committed beside its script.
     **In the game** (`render/hubNpcModels.js`, `render/HubNpcBody.jsx`): MobModel draws a hub NPC whose role has a
     model with that body once it loads, and the box villager until then or if the load fails (warned once, never
     retried). The body wears the mobs' own toon material with vertex colour, so every look MobModel writes into its
     materials (the contact flash, the flinch, the dissolve) reaches it; the ink outline follows the skin, on WebGL
     through drei's skinned hull and on WebGPU through the node outline, which now builds a skinned hull for a skinned
     parent. The face paint (eyes, brows, blush, nose, buckle) is a second skinned mesh with no outline, because a hull
     round an eye reads as spectacles. Each NPC clones its own bones (SkeletonUtils), and the walk fades in by the
     body's ground speed in world metres a world second, at a rate that keeps the stride on the ground. The GLB is
     imported as a URL, so the build hashes it under `assets/` and the offline copy precaches it; three's GLTFLoader
     is kept out of the boot `three` chunk (`THREE_GLTF_LOADER` in `vite.config.js`), so its 44 KB load with the model.
     **Gates:** `tests/render/hubNpcModels.test.js` parses the GLB with three's own loader (skinned, painted with more
     than 40 tones, under 6,000 vertices and 320 KB, eight bones, both clips; feet 0.5 m under the origin, 2 to 2.5 m
     tall, the face on +Z; clips loop without a seam; the outline on the body and not the face), and steps an instance
     (own bones; idle stands, the walk swings the legs and fades out; a frozen world holds). Each case is
     mutation-proven (the commit's trailer), for each of the four files; every hub NPC role has its own model.
     `tests/e2e/forge.spec.js` step 1b reads, in the booted game, that the four hub NPCs are drawn as their own
     authored bodies and Mara's has both meshes, her head turning over drawn frames; CI runs it.
     **Seen on:** Cycles renders of the model and the real component (HubNpcBody with MobToonMaterial and Outlines)
     drawn by three in a software browser, idle and walking (Mara; the other three on Cycles renders, front and back).
     Eye-level frames in the world on a real GPU are owed, so `REVIEW:storybook-voxel:v2-authored-characters` stays
     open; its next step is a mob. The four models add about 1 MB to the offline copy, loaded only when the hub draws
     them; quantizing them (KHR_mesh_quantization, which three's loader reads) is owed with the mob.
     **Reflection (RSI).** The first build scattered every block across the scene because bmesh's bevel drops vertex
     tags, which the builder used to tell a new block from the ones before it, and its colours were washed out because
     sRGB hex values went into a linear attribute: both were caught only by looking at a render, not by any number. A
     look change now has a render this session can read before anything lands, for characters as for tiles
     (`tile-preview.mjs`): the build script's optional third argument writes a front and back preview.
