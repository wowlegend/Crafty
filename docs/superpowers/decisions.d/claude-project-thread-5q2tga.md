## 2026-12-13 (The look: engine, art direction and the visual roadmap) — [KEVIN] "Graphics, visual beauty, UI, anything visual is top most important", "decide whatever is best. Free to change / delete anything in the past, including my decisions too"

D+1. **Crafty stays on three.js, moves its look from pixel-art voxels to "storybook voxel", and starts with painted
     block surfaces.** Kevin asked (2026-12-13) whether Unity, Unreal or newer three.js and tools are needed for a
     Zelda-like, beautiful RPG, told the session to judge by today's tools rather than by earlier rounds (which weaker
     models ran), and freed it to overturn any past decision, his own included. Research of 13 Dec 2026, on vendor
     pages and release notes:
     - **three.js r187** (30 Oct 2026) is current. WebGPURenderer is production-ready with an automatic WebGL 2
       fallback; r183 to r187 added better WebGPU shadows and storage textures, the LightProbeGrid GI addon, FSR and
       TAA upscaling, and SunLight cascaded shadows. Crafty is on `three ^0.187.0` with the WebGPU path behind
       `?renderer=webgpu` (items 580-594).
     - **Unity 6** exports to the web with WebGPU support still partial, baked GI only, and an empty 3D URP build near
       11 MB before any game; moving means a C# rewrite of 53k lines.
     - **Unreal** has had no web export since HTML5 left in 4.24; Pixel Streaming means paid servers per player, which
       the money bright line rules out.
     - **Godot** exports to the web through its WebGL 2 Compatibility renderer only, and C# cannot be exported there.
     - **The beautiful AI-built browser RPGs** are three.js games with authored or generated models and painted
       surfaces (for example Meng To's three.js RPG, whose characters Claude generated through an image-to-3D service,
       and The Lost Storm, a three.js isometric ARPG built with agents). Their look comes from art direction and
       assets, not from the engine.
     **Verdict:** no engine moves. A port would cost months and the web reach, for an engine whose web output is weaker
     than three.js r187's. The gap between Crafty and those games is art: 32 px pixel-art tiles magnified NEAREST, box
     characters with no models (no `GLTFLoader` in `src/`), cube trees and a heavy HUD.
     **What earlier rounds concluded, and what changed.** Unity was turned down around 2026-06-20 on a premise that does
     not hold (KEVIN-REVIEW-BATCH.md:405); Unreal and Godot were never assessed. The S1 north star (2026-05-30) asked for
     "a warm, hand-crafted voxel world, not raw Minecraft cubes", with Hytale and Fortnite as references, and Kevin asked
     for "never generic-voxel, never AI-slop" and "make everything visually STUNNING". The bold-flat lock then chose
     NEAREST texels, no PBR and solid tones, and items 20 (NEAREST magnification kept "for the pixel look") and 25-27
     (2-4 clustered solid tones per 32 px tile) refined it. Pixel art against painted surfaces was never weighed: the
     frames show the result reads as Minecraft, which is the look the north star rejected.
     **Art direction: storybook voxel.** Blocks stay the build grammar and the world stays a voxel world; surfaces,
     characters, foliage and light become painted and authored, in the class of Hytale and Dragon Quest Builders.
     The coherence pillars still bound every addition. **Supersedes** item 20's NEAREST magnification and item 25's
     two-to-four solid tones; item 25's frozen means and item 26's face variants stand (they keep the far field, biome
     tint, grass blades and ore glow on their inputs), and item 27 stands. The bold-flat lock's "no PBR" stays for now:
     V4 decides it on frames.
     **The roadmap, visuals first:** V1 painted block surfaces at higher resolution with smooth filtering (this entry's
     first PR); V2 authored characters and NPCs as glTF (CC0 packs or models built in the repo; GLTFLoader and its
     loader path are a new code path, recorded when they land); V3 trees and plants with rounded, painted canopies;
     V4 light (WebGPU as the default, which the WebGPU lane owns; LightProbeGrid GI, ambient occlusion, fog and grade on
     frames); V5 sky and water; V6 a lighter HUD. **Assets:** free and CC0 sources or models made in the repo; a hosted
     AI 3D service (Meshy, Tripo, Rodin) needs an account and credits, so it waits on Kevin's word, and open-weight
     image-to-3D needs a 24 GB GPU this project does not have.
     **Kevin's working preference** is item 595's ("Priorities and pace" in `CLAUDE.md`): a look change lands on the
     session's own frames and gates; his real-device frames are welcome evidence, never a gate the work waits on.
     Rows: `LANE:storybook-voxel` and `REVIEW:storybook-voxel:v1-painted-blocks` to `v6-lighter-hud`.
D+2. **V1 lands: block tiles are painted at 64 px and sampled LINEAR, trilinear between mips, anisotropy 8**
     (`frontend/src/world/proceduralTextures.js`, `TILE_TEXELS` and `LIP_TEXELS` in `materialGrammar.js`). Every layer
     is painted with continuous colour in linear light (stone faces and strata, domed cobbles in mortar, layered leaf
     clusters lit from the upper left, turf with tufts, dirt with lit pebbles, sand ripples, snow drifts, bark that
     runs up the trunk, ore nuggets as lit lumps on a grey matrix) and then scaled to the linear mean the light and
     colour work was tuned on, so the far field, biome tint, grass blades and ore glow keep their inputs; an ore scales
     only its nuggets, so its matrix stays the grey the glow's mask ignores. **Gates:** the tone-grammar cases of
     `material-grammar-gates` become a painted grammar (at least 10 colours a layer where the old grammar held 2 to 6;
     a neighbour step at most 0.7 of a four-texel step, where per-texel static sits near 1; seams as luminance steps;
     the frozen means, no black holes, the glow on nuggets only, side variants reading as their parents, bark grain up
     the trunk), each mutation-proven (the commit's trailer). **Cost:** the array is 64 x 64 x 19 (424,840 B with its
     chain, from 103,740 B) and one bake at load; the GPU fetch per fragment is unchanged. **Seen on:** the CPU diorama
     only (`frontend/scripts/visual/tile-preview.mjs`, written for this, before and after). The eye-level lookbook
     frames on a real GPU are owed: `REVIEW:storybook-voxel:v1-painted-blocks` stays open until they are read.
     **Reflection (RSI).** The look stayed locked in pixel art for six months because each round's frames were read
     against the last round's, never against the north star ("not raw Minecraft cubes"); and this session could not
     shoot the lookbook at all. **Process fix, in this PR:** `game-code.md` sends a session with no GPU to the CPU
     preview, before and after, rather than a blind repaint or a stall; and V2-V6 each close only on frames read against
     the storybook reference, not against the last frame.
