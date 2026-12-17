## 2026-12-17 (graphics thread: noon shafts, hub buildings, built-before-shown bodies, the browser floor)

D+1. **The sun's shafts blend by the sun's height** (render/sunShafts.js shaftStrength: full below y 0.2, 0.35 from
y 0.48; the arc's noon is 0.54). At noon facing the sun the shafts laid a pale veil over the top of the frame (real-GPU
frame eye-000 at 0.30); golden hour keeps every shaft. Both renderers read the one curve through the blend they already
had (GodRays' opacity, the WebGPU chain's gate uniform), so no pass or program changes. REVIEW:w2i:godrays-noon-glare
stays open until a real-GPU noon frame confirms it. Reflection: the real-GPU look frames (#125) turned a months-old row into a one-hour fix;
lighting rows are now judged on those frames, not on CPU reasoning.

D+2. **The Hearth's buildings are authored, painted models** (scripts/art/build-building.py: forge, stall, watchtower,
cabin; render/HubModels.jsx, a lazy chunk). Painted stone, planks, slate, clay and thatch, cooler toward the ground and
under eaves, in the mobs' toon material with shadows. The block stand-ins show until the models load and stay for a
model that fails. Supersedes the voxelKit-cube buildings of W3 M-HUB. Reflection: Blender's bevel and subdivide made
the first build differ run to run in vertex and corner order; the script now puts the mesh in one fixed order before
export, so check-models.sh can hold buildings byte for byte like the characters. A generator's output order
is part of what a byte-identity check depends on.

D+3. **Every authored body builds its shaders before it shows.** The dragon's wait (item 619) is now one hook,
render/useShadersBuilt.js, used by the dragon, the hub characters and the mobs: the body mounts hidden, the renderer's
compileAsync builds its programs against the scene's lights, then it shows and its caller drops the box stand-in
(MobModel keeps its box parts, elite features included, until then). A failed build or a renderer with no compileAsync
shows the body at once. REVIEW:v2:mob-body-first-draw-compile stays open on its long-task check.
Reflection: the dragon fix was written for one model and the same stall sat in every authored body; a fix to a seam
shared by several callers goes into the shared code in the same pass, and the row that named the copies was the prompt.

D+4. **Correction to item 599: Unreal now has an experimental browser export, and the verdict holds.** Item 599 said
Unreal has had no web export since 4.24. Unreal 5.9 (released December 2026) added an experimental WebGPU browser
export; it runs Unreal's mobile renderer (no Nanite, virtual shadow maps or ray tracing), ships a large wasm runtime,
needs very recent browsers, and its agent tools are bound to the editor, which a cloud session cannot run. Moving would
still be a full rewrite for a weaker web result than three.js r187's, so Crafty stays on three.js; the export is
re-checked when it leaves experimental. Kevin, 2026-12-17: "Stay in browser", and old phones, iOS versions and browsers
may "go obsolete"; "Crafty is supposed to be a sota game". So the browser floor moves up to WebGPU-capable browsers
(Chrome and Edge 140+, Safari 26.3+, Firefox 147+), with the WebGL path kept only as a fallback until Firefox ships
WebGPU on Linux and Android. The visual roadmap that follows from it, in order: WebGPU as the default renderer, TAA and
upscaling, better shadows with ambient occlusion and global illumination (three.js r187's LightProbeGrid), GPU-drawn
grass on the smooth ground, and compressed textures and models (KTX2). Reflection: item 599 stated a vendor's
capability as a timeless fact; a claim about a vendor carries its date and is re-checked when a decision rests on it.
