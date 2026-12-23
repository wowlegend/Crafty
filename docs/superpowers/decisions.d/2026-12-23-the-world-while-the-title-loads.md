# The world gets ready while the title loads

Kevin, 2026-12-23: "100x better and faster, across everything". Follows `2026-12-23-title-first-land-nearest.md`: the title
draws first, so everything behind it can be prepared, sent or put off without anybody waiting.

**Prepared by the build.** The block textures are painted once, by the game's own painter, into 76 KB (`world/blockTexels.js`)
instead of 210 to 410 ms of every page's main thread. Rapier's WebAssembly is a file that compiles as it streams, taken from
the package we already had: `rapier3d-compat` holds the same .wasm beside its base64 copy, so the plain `rapier3d` package,
with a second version to keep in step, was not needed (`vite.config.js` streamRapier). A Rapier that changes shape fails the
build.

**Started with the title.** The terrain worker and its streamer (`world/terrainStream.js`) need neither the renderer nor
Rapier: the player's view is built while those are still on the line, and lands when the scene mounts.

**Not waited for.** React holds back what a Suspense boundary waited for until 300 ms after the last fallback, so the scene is
kept in state (`ui/lazyScene.js`) and Rapier is started under the key `<Physics>` asks for.

**Spread out.** Behind the title a frame that would meet a new material waits while three's compileAsync builds it, 8 ms at a
time (`render/warmWorld.js`): the first frame used to build every program in one task. The sun's shadow programs are still
built in the first drawn frame, because compileAsync skips them. Play is never held.

**Put off.** The soundtrack (1.9 MB, more than the game) loads once the world stands; synth voices are made when asked for or
in idle moments; the offline copy is made after the world is built.

**Not sent.** A WebGPU page no longer downloads pmndrs postprocessing, nor a WebGL page three's node build. The offline copy
holds both, since WebGPU is the default and was missing from it.

**Cached for good.** `/assets/*` is immutable (`vercel.json`). The risk taken: if the host puts the same header on a 404, a tab
left open over a deploy can remember that a chunk is missing, which matters only if a rollback brings that very file back.

Measured on one 4-core machine with a software GPU, 20 Mbps and 40 ms, the build before and after in turn: world built 4.98 s
to 2.43 s, main-thread long tasks before it 3.4 s to 1.3 s, the longest 785 ms to 320 ms. Absolute times there mean little;
`perf.yml` has the real GPU's.

Given up: the title's own 3D backdrop still draws with WebGL, so a WebGPU page keeps three's WebGL renderer. Left: the
scene's first React commit is one task (about 280 ms on that machine).
