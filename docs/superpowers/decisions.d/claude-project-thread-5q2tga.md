## 2026-12-17 — the WebGPU look: overlays survive TAA, the night sea, the hands; the lock under main's rules; ten e2e shards

D+1. **Transparent overlays leave TRAA's history alone, through a reactive mask** (frontend/src/render/nodePostFx.jsx).
The real-GPU WebGPU frames of #130 lost the fireflies, the rain and the clouds once TRAA was on: they write no depth
or velocity, so TRAA reprojected the ground's history under them and its variance box clipped a few-pixel light to a
twentieth. The world pass now draws its opaque surfaces, then its transparent ones under their own targets: the
ground's albedo, normal and motion stay under an overlay (the sea, which writes depth, still writes its own albedo and
normal), and the overlay's alpha is max-blended into the velocity target's unused alpha, where the chain shows the
current frame (FSR's reactive mask). The mask rides in that alpha because a fifth target would cost 40 bytes a pixel
where WebGPU guarantees 32. The node bloom's radius stays 0: tried at pmndrs' 0.85, three's BloomNode laid a haze over
the whole frame that lifted the characters' outlines off their ink and tinted the grey card (feedback-grammar and
light-script failed under WebGPU), while the firefly's halo came back with the reactive mask alone. Reflection: TRAA landed judged on a frame with no particles in it; a temporal pass needs a frame where
something moves and writes no depth before it is called done, and the look runner now shoots both renderers. The second draw
lifts the scene's sky first: three r187 clears colour and depth for a Color background even with autoClear off, and
this PR's own real-GPU WebGPU frames showed the world wiped to the fog colour before the fix; the look runner caught it
before landing, which is what it is for.

D+2. **The night sea fades as the land does; it did not turn cyan between Dec 13 and Dec 17** (frontend/src/render/
oceanLook.js NIGHT_DESAT, NIGHT_EMISSIVE_DIM, nightOf). The coast frame at 0.75 reads the same sea colour on the Dec 13
look sheets as on Dec 17 (sRGB 28, 98, 133 on both); the dark sheets were nights with mobs near the player, under the
danger mood's dense fog. Still, the calm midnight sea kept all its chroma for its lightness while the land lost half
(OKLCH C/L, on the light gates' model and on the frames alike), so it read as lit tropical water. The cyan the look runner
flagged is that calm sea under the WebGPU renderer, the default since Dec 17, whose node ocean lacked any night term
(main's WebGPU coast frame at 0.75 reads sRGB 33, 84, 104; with this fix 53, 64, 81). By night the water's
albedo now gives up 0.8 of its chroma toward its own luminance and its emissive 0.85 of its glow, weighted by the sun's
height, in the classic patch and the node twin; the model puts the midnight sea's C/L at 0.61 of noon's. Reflection: a
look sheet whose mood is not pinned compares different weather; the look runner should record the danger mood per
frame before a frame pair is read as a regression.

D+3. **The first-person hands draw under WebGPU** (frontend/src/render/viewmodel.js squashDepth). The hands' camera
squashes its depth into the nearest slice so they never sink into a wall; the squash assumed WebGL's clip range
[-1, 1], but under WebGPU the renderer sets the camera to its own range [0, 1] before projecting, so the squash mapped
the near plane below zero and every hand fragment was clipped. squashDepth now takes the camera's coordinate system and
maps [0, 1] to [0, slice] there. Reflection: a camera that edits its projection matrix by hand is a renderer seam; the
WebGPU switch needed a sweep for every `projectionMatrix.elements` write, and the look runner's WebGPU frames should
fail when the hands are absent.

D+4. **Every land.mjs run takes the lock's rules from main** (frontend/scripts/dev/land.mjs runMainCopy). At 12:14 on
Dec 17 #132 cleared #128's lock 84 seconds after its claim: #132's branch predated the fix that counts a claim as acting
(item 702), and each session runs land.mjs from its own branch, so a branch cut before a rule changed applied the old
rule to everyone. A run whose copy differs from main's now runs main's copy, written beside it as `.land-main.mjs`
(ignored) so its relative imports resolve; `LAND_SELF=1` runs the branch's own copy, for a lane trying a change to it.
The same morning #128's merge with main dropped its fragment's dated heading and prepare refused it under the lock; a
unit test now runs the fold's own check on every fragment, so the push's CI finds it before the claim. Reflection: a
tool that enforces a shared protocol must run one version for everyone; reading it from each actor's checkout let a
fix land and still not apply, and the gap showed only when a stale branch acted on a live one.

D+5. **The WebGL e2e suite runs in ten shards, not eight** (.github/workflows/ci.yml). With First Night's specs (#123)
merged, main's shard 7/8 ran 26 of its 35 minutes on a first pass, and #128's run took it past the cap with one retry
each of shrine-hold and start-before-built: cancelled with all 24 finished tests green, so `ci ok` failed on a verdict
it never got. Ten shards cut each shard's wall time by a fifth; the cap and the retries stay. Reflection: a lane that
adds slow specs moves every other lane's shard toward its cap; the landing that adds them should check the slowest
shard's first-pass time against the cap, as #123's did not.
