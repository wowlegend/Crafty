# The land is one object

A frame's cost was measured on a real GPU (perf.yml run 51247941334, an M1): the main thread, not the GPU, was the limit,
at 14 ms walking and 34 ms on a crowded night, and nearly all of it was three's renderer preparing draws in JavaScript. Every
chunk was a mesh, drawn in the view and in each of the sun's three cascades: about 250 of 480 draws.

**All chunks share one set of buffers and are one object** (`world/landMesh.js`), which draws an index range for each chunk a
camera sees. **A chunk is no longer a React component** (`world/land.js`): one call makes it drawn, solid and known to the
ground index, with no commit, no scene objects and no @react-three/rapier body copied every physics step.

**Hidden caves are left out.** Four fifths of the land's triangles are cave walls no sky reaches. The sun's maps never draw
them, and the view draws them only for the chunks within three rings, or everywhere when rock is over the camera.

The land material reads its tables (tile layers, biome tint, ore glow) per vertex and carries them flat. They were uniform
arrays, which three uploads again for every draw, and the varyings had to be packed anyway: WebGPU allows 16.

Given up: past three rings a cave mouth that leads across a chunk border can show a gap. If one is ever seen, the section
masks the worker sends (`world/caveCull.js`) can find those chunks.
