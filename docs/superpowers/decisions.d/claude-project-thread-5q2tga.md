## 2026-12-13 (The look, V2: authored characters) — [KEVIN] "Graphics, visual beauty, UI, anything visual is top most important"

D+1. **V2 starts: the four hub NPCs are drawn as authored, rigged, animated models, built in the repo with Blender.**
     The look's roadmap (item 599) gives V2 authored glTF characters from CC0 packs or models made in the repo. The
     CC0 sites (Kenney, Quaternius, Poly Pizza) are not reachable from the cloud sessions that do this work, and the npm
     packages that repack such models are small, young and of unverified provenance, so the models are made here:
     **Blender 5.3 runs headless as its Python module** (the `bpy` wheel from PyPI, installed in a throwaway venv; no
     GPU needed: Cycles renders a preview on the CPU in seconds). `frontend/scripts/art/build-character.py` builds the
     model from code: soft-voxel blocks (bevelled, three segments) with painted vertex colour (a light top, a cool
     foot, a warm crown, sRGB converted to linear), skinned rigidly to an eight-bone rig, with two looping clips
     (`idle` 4 s: a breath, a slow look left and right; `walk` 1 s: a two-step stride), and exports one GLB with no
     material for each hub NPC (`frontend/src/render/models/hub-<role>.glb`, 230 to 270 KB and under 4,000 vertices
     each; the build is byte-deterministic). One rig and one pair of clips serve all four; each has its own build:
     Mara the Smith (apron, hammer, braid), Bram the Trader (stout, green waistcoat, broad hat, beard, coin purse),
     Old Pike the Warden (moss cloak with its hood down, long grey beard, a pike taller than he is) and Sister Wren
     (dusty-blue robe to the ankle, cream apron, white headscarf, a satchel of herbs).
     Blender is an authoring tool, not a dependency: CI never runs it, and the GLB is committed beside its script.
     **In the game** (`render/characterModels.js`, `render/CharacterBody.jsx`): MobModel draws a hub NPC whose role has a
     model with that body once it loads, and the box villager until then or if the load fails (warned once, never
     retried). The body wears the mobs' own toon material with vertex colour, so every look MobModel writes into its
     materials (the contact flash, the flinch, the dissolve) reaches it; the ink outline follows the skin, on WebGL
     through drei's skinned hull and on WebGPU through the node outline, which now builds a skinned hull for a skinned
     parent. The face paint (eyes, brows, blush, nose, buckle) is a second skinned mesh with no outline, because a hull
     round an eye reads as spectacles. Each NPC clones its own bones (SkeletonUtils), and the walk fades in by the
     body's ground speed in world metres a world second, at a rate that keeps the stride on the ground. The GLB is
     imported as a URL, so the build hashes it under `assets/` and the offline copy precaches it; three's GLTFLoader
     is kept out of the boot `three` chunk (`THREE_GLTF_LOADER` in `vite.config.js`), so its 44 KB load with the model.
     **Gates:** `tests/render/characterModels.test.js` parses the GLB with three's own loader (skinned, painted with more
     than 40 tones, under 6,000 vertices and 320 KB, eight bones, both clips; feet 0.5 m under the origin, 2 to 2.5 m
     tall, the face on +Z; clips loop without a seam; the outline on the body and not the face), and steps an instance
     (own bones; idle stands, the walk swings the legs and fades out; a frozen world holds). Each case is
     mutation-proven (the commit's trailer), for each of the four files; every hub NPC role has its own model.
     `tests/e2e/forge.spec.js` step 1b reads, in the booted game, that the four hub NPCs are drawn as their own
     authored bodies and Mara's has both meshes, her head turning over drawn frames; CI runs it.
     **Seen on:** Cycles renders of the model and the real component (CharacterBody with MobToonMaterial and Outlines)
     drawn by three in a software browser, idle and walking (Mara; the other three on Cycles renders, front and back).
     Eye-level frames in the world on a real GPU are owed, so `REVIEW:storybook-voxel:v2-authored-characters` stays
     open; its next step is a mob. The four models add about 1 MB to the offline copy, loaded only when the hub draws
     them; quantizing them (KHR_mesh_quantization, which three's loader reads) is owed with the mob.
     **Reflection (RSI).** The first build scattered every block across the scene because bmesh's bevel drops vertex
     tags, which the builder used to tell a new block from the ones before it, and its colours were washed out because
     sRGB hex values went into a linear attribute: both were caught only by looking at a render, not by any number. A
     look change now has a render this session can read before anything lands, for characters as for tiles
     (`tile-preview.mjs`): the build script's optional third argument writes a front and back preview.

D+2. **The first authored mob: the wild skeleton is drawn as the Bonepicker, and the character body loads in its own
     lazy chunk.** The same builder (`build-character.py bonepicker`) makes a gaunt ossuary scavenger 2.7 m tall (bone
     limbs, a ribcage with the gaps painted dark, a torn dusk mantle, a rusted pick, a skull with sunken sockets) on the
     same eight-bone rig with its own clips (a jerky walk, an idle that tilts the head), scaled from the NPC rig so one
     skeleton and one loader serve both. Its eyes are a third skinned part (`-glow`), drawn in `HOSTILE_EYE` with an
     unlit material and only when MobModel's own `hasHostileEyes` says so, so the hostile tell keeps one source of
     truth. Only a wild skeleton draws it: a bound ally, a hybrid (`bodySize`, `legMode`) and any mob type without a
     model keep the box body, and an elite keeps its elite features over the model. The skeleton went first, not the
     zombie, because 37 e2e reads use the zombie as the workhorse mob, several by its box body's pixels (the toon
     band count, the flinch tint); no e2e reads the skeleton's box. The zombie model (the Husk) waits for a lane that
     moves those reads to the model on CI. **The rename:** the NPC-only names became the character's
     (`render/characterModels.js`, `render/CharacterBody.jsx`, `scripts/art/build-character.py`). **The lazy chunk:**
     the body, its instance code (`render/characterInstance.js`: SkeletonUtils, the clip blend) and three's
     GLTFLoader now load together on the first model, through `loadCharacter` in `CharacterBody.jsx`; only the URL
     table and the cache stay at boot. On the main of the time the boot app code went from 652.1 KB (over its 651.7 KB
     budget with the mob wired) to 650.4 KB. #119 then landed 203 B under the ceiling, so V2's boot wiring (the model
     table, its five URLs and MobModel's choice, 1,299 B, which MobModel needs synchronously) takes the ceiling to
     668,642 B in its own commit, keeping main's 203 B. **Gates:** `characterModels.test.js` reads the Bonepicker's file
     like the four NPCs' (2.5 to 3 m tall, feet 0.6 m under the origin, its glow part in front of the head and out of
     the outline) and which characters draw a model (a wild skeleton yes; an ally, a hybrid and a zombie no), each
     mutation-proven; `forge.spec.js` step 1c spawns a skeleton in the booted game and reads its three parts.
     **Reflection (RSI).** Wiring the mob put the boot bundle 0.4 KB over budget; the first instinct was to raise the
     budget in its own commit, which the gate allows. Splitting the chunk took ten minutes and left boot smaller than
     before the mob, so a budget overrun now gets one look at what could load later before anyone raises the number.

D+3. **The five character models ship quantized (KHR_mesh_quantization), 1.26 MB down to 826 KB, positions kept
     float.** `build-character.py` now runs gltf-transform's `quantize` (pinned `@gltf-transform/cli@4.5.1`, MIT, by
     three.js's glTF maintainer, run with npx as an authoring tool like Blender, not a dependency) on its export:
     normals and colours as 8-bit normalized integers, skin weights as 8-bit. Positions stay float because quantized
     positions are dequantized through the inverse bind matrices, and the ink outline (drei's skinned hull on WebGL,
     the node outline on WebGPU) pushes the skin along its normals before skinning, so it would be drawn as thick as
     that scale; positions quantized too saved 4 % more. three's GLTFLoader reads the normalized attributes, and
     three r187's WebGPU backend pads an 8-bit VEC3 to `snorm8x4` (`WebGPUAttributeUtils`). All five rebuild
     byte-identical through the script. **Gate:** each model file is under 200 KB, with normal, colour and weight
     arrays normalized integers and positions float (mutation: the unquantized healer and a position-quantized one
     each go red). Real-GPU frames of a quantized body are still owed with V2's.

