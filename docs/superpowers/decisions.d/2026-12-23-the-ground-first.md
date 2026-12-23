# The first picture is the ground, the water and the sky

The world's first frame built every shader it met: about a second in which the page answered nothing, right after the
ground was there. It now shows the backdrop (`render/stagedDraws.ts` BACKDROP) and gives 12 ms a frame to the rest until
nothing is left out, then 4 ms. Shadows wait for what the player looks at. A slow machine gives a quarter of its long
frames instead, or its world would take minutes to stand.

The Lost Pup's trail is searched a few milliseconds at a time before the missions are installed (`missions/pup/where.ts`
findPupSite): the search took a tenth of a second or more on the main thread, and must give the same trail as before.

Measured on a software renderer, from the click on Start to the first step: 5.9 s before, about 3.1 s after.
