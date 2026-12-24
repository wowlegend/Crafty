# The soft ambient light reads a small copy of the frame (Dec 24, 2026)

three's SSGI took 22 of the 77 ms of a laptop's frame at high on the rented M1: each point read depth, light and facing at 24 places
far across the full frame, about seventy reads and hardly one of them near the last. `render/ambientLight.ts` is the same method
(horizons as 32 bits) on a copy at half the size, light and distance in one texel, with smaller and smaller copies: a step far
out reads a small one. `npm run draw -- --finish` draws the ambient light too now, as the high tier does; it had been left out.

Kept: strength, reach and thickness, so the picture is the one it was (village and meadow drawn beside the old, mean difference 2 to 3 of 255).
