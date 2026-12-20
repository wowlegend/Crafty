## 2026-12-20 (a guiding beam steps aside on arrival) — [LOOP]

D+1. **The guiding beams fade out as the player arrives: gone within 40 m of their target, whole past 120 m**
(frontend/src/world/beaconFade.js, Terrain.jsx FarBeacon). The first real-GPU frames of the dragon arena (item 857's
run on 5db0a7c4) showed a flat violet wall over the left third of the rest, fireball and summon frames, and a teal pair
of columns on the right. Neither was a renderer fault. They were FarBeacon's two guiding beams: the Blight Heart's 8 m
halo and 3.4 m core standing on the lair 16 m from the arena camera, and the beam to the nearest dark shrine 37 m
away. They are drawn wherever the target is once the player is within 150 m of it, so on arrival they stood beside the
camera. A beam's opacity is now its material's own times beaconFade(distance), a smooth step from 0 at 40 m to 1 at
120 m; from spawn and across the frontier it is unchanged, and at the lair the monolith (world/LandmarkField.jsx) and
the shrine itself are in sight. The look workflow now shoots the dragon arena when a change touches a beacon as well as
the dragon, so this fix is seen on the real GPU. Reflection: the frames that showed the wall were the first ever taken
at the lair, because the dragon set is opt-in; a view the lookbook never stands in hides every fault that only shows
there, so a fix to a place is shot at that place.
