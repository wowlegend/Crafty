# Rattle was built, tried on the ground builder and left out

Rattle is Anthropic's Rust-like language, released on 17 December 2026 (commit 3237c14, a research preview that says it is not
maintained). It was tried for two things: faster compiling and a faster game. The compiler was built from source and run on the same job
as [Rust](2026-12-23-rust-test.md): the ground's field and smooth mesh for 196 chunks of a real world. One source file served both
languages, and every version made the game's own ground, identical to the last bit. All on one 4-core machine, Node 24.

| a chunk | the field | the smooth mesh | runs in a browser |
|---|---|---|---|
| Crafty's TypeScript | 0.18 ms | 1.25 ms | yes |
| Rust, native | 0.07 ms | 0.62 ms | no |
| Rattle, native | 0.08 ms | 0.56 ms | no |
| Rust, WebAssembly | 0.15 ms | 0.75 ms | yes |
| Rattle, WebAssembly, by an outside add-on we had to extend | 0.13 ms | 1.08 ms | yes |

| compiling | Rattle | Rust | Crafty today |
|---|---|---|---|
| a small edit | 0.005 s | 0.17 s | 0.02 s, on the dev server |
| the 500-line job, unoptimised | 0.05 s | 0.25 s | |
| a program of a million lines, unoptimised | 48 s | 186 s | |
| Crafty's 129,000 lines | | | 8 s to build, 5 s to type-check |

Rattle does what it says: it compiles several times faster than Rust, its code is as fast, and it proved the job memory-safe with no
annotation in 10 s. It is left out because:

- **It makes no browser code by itself.** It writes x86-64 Linux programs only, and has no option for another target. An outside
  add-on that has one was tried too (below).
- **Compiling is not the wait.** A change's checks take about three minutes, of which the build is 4 s and lint and types 4 s. The
  longest step is running the tests.
- **There is little to win.** The worker spends about 6.7 ms on a chunk, off the main thread. Rust in WebAssembly, the nearest thing a
  browser can run, would save about 0.5 ms of it. Over half of the source works directly with three.js, React or the page.

## The browser add-on

[davesnx/rattle-wasm](https://github.com/davesnx/rattle-wasm) (commit f37c7a5) adds `--target wasm-js` to the compiler. As it stands it
cannot build the ground: it knows whole numbers only, with no `f32` or `f64`, and no SIMD. We gave our own copy of it fractions, about
200 lines, and then the ground came out identical to the last bit. Timed on GitHub's M1 Mac, the field and the mesh of a chunk together,
the best of two runs (the machine is shared, so a tenth either way is noise):

| a chunk | Chrome 159 | Safari 27.2 | the file |
|---|---|---|---|
| Crafty's TypeScript | 0.91 ms | 0.85 ms | |
| Rust, WebAssembly | 0.60 ms | 0.60 ms | 15 KB |
| Rattle, as the add-on writes it | 0.88 ms | 0.91 ms | 27 KB |
| Rattle, without the add-on's overflow and range checks | 0.73 ms | 0.71 ms | 22 KB |

Rattle's own native code has no such checks, since it asks for a proof instead, so the last row is about what a finished add-on would
give. Compiling was quick again: 0.013 s for the job and 0.003 s after an edit, where Rust takes 0.4 s. It changes nothing. As it is, it
gains nothing over today's code; at its best it saves less than Rust would, and either is a few hundredths of a chunk's work, off the
main thread, where no player would see it.

Look again when Rattle itself can build for WebAssembly, with fractions and SIMD, and there is a job that is mostly arithmetic of our own.
