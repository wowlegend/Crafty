## 2026-12-17 (the flaky tests, step 2 of the order) — [KEVIN] "Go in that order" (2026-12-13, items 1 then 2)

D+1. **light-pool reads the lights-state version, not the program count.** The spec claims that casts and chest
beacons never change the point-light count, so no lit shader re-links. Its second instrument, `renderer.info.programs`,
counts every live program, and on main fd881a25 and on PR #125 it moved 115 -> 116 and 101 -> 103 while every one of
the 20 samples held five point lights: effects that build and dispose their own material move it by one or two, which
says nothing about lights. A light-count change re-links every lit material at once. The new read is the
`lightsStateVersion` lit materials were last drawn under (`render/litStateVersion.js`, through DEV `readPostFx`):
three r187 bumps it exactly when the light structure changes, and it never moves back, so it also catches a raw light
that mounts and unmounts between two reads, which a count that returns to its old value misses. The spec mounts one raw
point light at the end and requires the version to move, so its own red path runs on every CI run. WebGPU keeps no
such record and stays on the program count. Reflection: this flake cost a cancelled shard on PR #125 and a retry on
main; the trace that settled it (`[light-pool] ... programs[live mobs]`) was already printed by the spec, and reading
it before theorising about mobs would have saved an hour. The process fix is in the spec itself: an instrument that
cannot be shown red in the same run is not trusted.
