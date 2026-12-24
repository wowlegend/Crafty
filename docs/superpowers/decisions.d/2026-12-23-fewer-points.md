# Two thirds of the points, and the edges given back

`?points=0.67` shades that part of the points a frame would, and TAAU (`render/steadyTaau.ts`) rebuilds the canvas from
them. The canvas keeps its size, so text, panels and the last step stay as sharp as they were. On the runner's M1, alone
(`scripts/perf/card-parts.mjs`, a 3456 x 2234 canvas at high), a frame keeps the card busy for 58 ms in place of 78; at four
fifths 66, at half 48. Nearly all of a frame is what each point costs, so this is the shortest way to a cooler machine.

Rebuilding took about a tenth of the finest edges on a walk (blades of grass, far fences, leaves against the sky).
`render/crisp.ts` puts them back: each pixel is pushed away from its four neighbours, never past the range they span, so no
edge gets a halo. The less is shaded, the more it does.

**The normal way since the evening of the same day, on big screens** (`pixelBudget.ts` `shadedShare`): a frame of up to 1.9 million
points is shaded whole, a bigger one down to two thirds. A phone's is about a million, and there it saved a tenth at most. A
crowded night looked the same on the Mac at both sizes; a sword fight drawn twice, frame for frame, lost 7 in 100 of its finest
marks and 1 in 100 once textures were read a step finer (`2026-12-23-textures-a-step-finer.md`). `?points=1` shades them all.

Weighed at the same time and left out: skipping the trees, rocks and land that stand hidden behind other things. In five
places 4 to 25 in a hundred of their triangles were hidden, out of about 300,000, which is far less than what a point costs.
