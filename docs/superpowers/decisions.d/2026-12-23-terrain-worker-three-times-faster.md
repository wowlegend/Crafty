# The terrain worker does a third of the work for the same land

One chunk took 15.8 ms (p50) and takes 4.5 ms, measured in node on the same box; the output is the same to the byte, held
by digests taken from the old worker (`tests/gates/terrain-worker-pin-gates.test.js`). Most of what went was scanning:
the cube mesher walked every cell of smooth ground to find no cube, twice where a chunk had trees, and the cave pass
counted 26 neighbours a cell where a running sum does.

A mesh now names its sky-lit triangles first (`surfaceIndexCount`) and carries a mask per 16 m section of which of its
faces join through air (`world/caveCull.js`), so the drawing can leave out caves nobody can see: they are 81% of the land's
triangles. Nothing is hidden by it yet.

An edit re-meshes only the chunks whose mesh it can change, and a re-mesh names what it left alone. The meadow is built
for the layers the tier draws.

Rust compiled to WebAssembly was weighed and left out: the loops left are 3D noise (0.75 ms) and the smooth mesh (1.1 ms),
about 1 ms to win for a second toolchain. Rattle builds Linux programs only, so nothing of it can run in the page.
