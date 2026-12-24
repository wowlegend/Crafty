# Rust and Rattle were tried on the ground builder and left out

The one heavy job of our own is the terrain worker's: the ground's field and its smooth mesh. It was written again in both, December 2026, over
the same 196 chunks, and every version made the same ground to the last bit. The field and the mesh of one chunk, on an M1:

| | Chrome | Safari |
|---|---|---|
| Crafty's TypeScript | 0.91 ms | 0.85 ms |
| Rust, WebAssembly | 0.60 ms | 0.60 ms |
| Rattle, WebAssembly, by an outside add-on that we had to teach fractions | 0.88 ms | 0.91 ms |

All of the worker's work on a chunk is some 4 to 7 ms, off the main thread, so either saves what no player sees. Rattle compiles several times
faster than Rust, but a build here takes seconds and a change's checks minutes, nearly all of it tests; by itself it writes Linux programs only.
Physics is Rust already (Rapier). Look again when a job is mostly arithmetic of our own over big arrays, such as erosion.
