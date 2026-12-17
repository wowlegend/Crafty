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

D+5. **WebGPU draws by default where the browser gives a hardware adapter (step 5 of the WebGPU plan); supersedes the
step-5 bar of item 583.** Item 583 held the default until the WebGL 2 fallback held every e2e shard and Kevin had checked
the frame time on his own devices. Kevin, 2026-12-17: "Stay in browser", old phones, iOS versions and browsers may "go
obsolete", "Crafty is supposed to be a sota game", and nothing waits on his hands. So render/rendererBackend.js asks
`navigator.gpu` for a high-performance adapter before the game first renders (at most 1.5 s): a hardware adapter gets
three's WebGPURenderer on WebGPU; no `navigator.gpu`, no adapter, the software fallback adapter, a rejection or a late
answer get the WebGLRenderer. The fallback 583 worried about, WebGPURenderer's own WebGL 2 backend, is therefore no
player's default (only `?renderer=webgpu` reaches it), so its open rows (the Talents stall, the slow-frame specs, the
First Night regen spec on that backend, a context restore that never comes) stay LOW work on a path no player takes. On
real WebGPU a lost device gets the save-and-reload panel (item 584). The required e2e suite pins `?renderer=webgl`
(tests/e2e/_renderer.js), the path a browser without an adapter takes; real WebGPU is drawn by the look workflow's
macOS runner (Metal), whose frames this PR carries, and the Show Stats readout names the adapter. `?renderer=webgl` is
the way back for any one browser; reversing the default is one line. The build now targets Chrome and Edge 140, Firefox
147 and Safari 26 (es2024). Kevin's feel on his own devices is a Kevin row, not a gate. Reflection: 583 tied the default
to the fallback path's CI health, but the default choice never needed that path; asking which path a player actually
lands on dissolved most of the bar.

D+6. **Temporal AA on WebGPU.** Where WebGPU itself draws, three's TRAA resolves the world's frame (jittered
camera, the world pass's velocity and depth, a clamped history) before the grade, shafts and bloom read it, in place of
SMAA after the grade. Why: edge crawl on foliage, terrain silhouettes and far geometry in motion is the loudest thing
that separates a browser frame from a console frame, and SMAA sees one frame. Three's WebGL 2 backend keeps SMAA, since
its history would trail whole seconds behind the view at CI's software frame rate. TAAU (render below native, resolve
up) is the next step once a real-GPU frame shows the resolve holds. Reflection: the first build caught a TSL import
(`output`) shadowed by a local of the same name; a gate that builds the chain on both backends caught it before any
browser did, which is the reason node chains get built in the unit gates and not only in e2e.

D+7. **Soft ambient light on the WebGPU high tier** (render/nodePostFx.jsx AmbientPassNode, render/quality.js
`ambient`). Under the temporal chain the world pass also writes albedo and a packed normal, and three r187's SSGI at
half size darkens the frame by its occlusion and adds one bounce tinted by each surface, before TRAA resolves it. Why:
the smooth ground and the painted models have no contact shading (the mesher's vertex AO only ever darkened block
corners), and light carried from a lit wall into a shaded one is much of what reads as a hand-lit world. Gated like
the shafts, high tier only, since item 29 dropped N8AO for 15 to 31% of an M3 Max frame on WebGL and no real-GPU timing
of this pass exists yet; the tier governor steps a machine down if it costs too much. Left out where the adapter cannot
render SSGI's 11-11-10 float target. Reflection: three ships a finished SSGI with a TRAA-aware noise pattern, so the
right move was to compose it as its example does and gate it, not to write AO of our own.

D+8. **A body whose model has built before draws at once** (render/useShadersBuilt.js), refining D+3. Every mob that
came into view drew the box mob for the few frames its body's build took, and the box's own materials linked a program
and released it on unmount: e2e light-pool caught renderer.info.programs moving by one or two each round. A model's
programs are shared by all its bodies, so only its first body waits. Reflection: D+3 was proven by a unit gate on the
hook and a long-task question; the spec that counts programs in play was the one that saw what a stand-in costs, which
is why a change to what draws while loading runs the e2e before it is called done.
