## 2026-12-17 (graphics thread: a claim restarts the landing lock's idle clock)

D+1. **A claim restarts the holder's idle clock** (frontend/scripts/dev/land.mjs holderIdle). The clock started at the
later of the head's push and its `ci ok` verdict, never at the claim, so a PR that waited its turn with a green head
read as stopped the moment it took the lock. #128 claimed at 08:10:46Z with `ci ok` green since 07:10; #130's claim
nineteen seconds later "landed it for it", pushing #128's pre-fold head to main, and #130 then folded #128's fragment
as its own items. Nothing was lost (the code was green and is live; the items are numbered once), but the landing was
not the holder's. Reflection: the idle rule was written for a holder whose CI finishes while it holds the lock; every
rule that reads time since an event needs the event that started the holder's turn too, and its test now has the case.

D+2. **Transparent overlays leave TRAA's history alone, through a reactive mask** (frontend/src/render/nodePostFx.jsx).
The real-GPU WebGPU frames of #130 lost the fireflies, the rain and the clouds once TRAA was on: they write no depth
or velocity, so TRAA reprojected the ground's history under them and its variance box clipped a few-pixel light to a
twentieth. The world pass now draws its opaque surfaces, then its transparent ones under their own targets: the
ground's albedo, normal and motion stay under an overlay (the sea, which writes depth, still writes its own albedo and
normal), and the overlay's alpha is max-blended into the velocity target's unused alpha, where the chain shows the
current frame (FSR's reactive mask). The mask rides in that alpha because a fifth target would cost 40 bytes a pixel
where WebGPU guarantees 32. The node bloom's radius goes from 0 to pmndrs' 0.85, so a WebGPU firefly has the glow the
WebGL one has. Reflection: TRAA landed judged on a frame with no particles in it; a temporal pass needs a frame where
something moves and writes no depth before it is called done, and the look runner now shoots both renderers.

D+3. **The night sea fades as the land does; it did not turn cyan between Dec 13 and Dec 17** (frontend/src/render/
oceanLook.js NIGHT_DESAT, NIGHT_EMISSIVE_DIM, nightOf). The coast frame at 0.75 reads the same sea colour on the Dec 13
look sheets as on Dec 17 (sRGB 28, 98, 133 on both); the dark sheets were nights with mobs near the player, under the
danger mood's dense fog. Still, the calm midnight sea kept all its chroma for its lightness while the land lost half
(OKLCH C/L, on the light gates' model and on the frames alike), so it read as lit tropical water. By night the water's
albedo now gives up 0.8 of its chroma toward its own luminance and its emissive 0.85 of its glow, weighted by the sun's
height, in the classic patch and the node twin; the model puts the midnight sea's C/L at 0.61 of noon's. Reflection: a
look sheet whose mood is not pinned compares different weather; the look runner should record the danger mood per
frame before a frame pair is read as a regression.
