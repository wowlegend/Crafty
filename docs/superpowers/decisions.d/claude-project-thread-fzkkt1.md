## 2026-12-17 (the dragon's fireball spec under WebGPU) — [LOOP]

D+1. **The fireball spec counts its 8 s on the clock the fireball flies on, and draws a quarter-size canvas under
`?renderer=webgpu`.** Main 59fdec7b's e2e-under-WebGPU run (50090117946, shard 2) failed
`dragon-fight.spec.js:251` 3 of 3 with "the fireball never burst in 8 s of world time" (waited 8019, 8255 and 8136
world ms, burst null); main e39a0ea3's run had passed it in 1.0 min, and the trees landed between them. The wait was
bounded by `worldNow`, wall time minus freezes, while BossEntity flies the fireball by `worldDelta`, each frame capped at
MAX_FRAME_STEP_SEC (0.25 s, at most 4 m of flight at 16 m/s). At the forced workflow's frame times, 8 s of `worldNow`
was about five frames, too few for the windup and the flight. The budget now sums each frame's world advance capped at
that step, the rule `.claude/rules/gates-and-probes.md` item 8 already states for anything that moves; the 20 s wall
cap is unchanged, and the red now prints the stepped time and the frames drawn. The spec reads no pixel, so it takes
item 710's quarter canvas under the WebGPU arm only; the WebGL arm keeps the suite's cap. The workflow now also runs
when this spec changes, so the PR's own run is the proof. Registry REVIEW:webgpu-step4:slow-frames gets the evidence.
Reflection: item 8's rule was written on December 13 for the first-night beats, and this older spec was never swept
against it; the sweep of every e2e wait bounded by raw `worldNow` found this one alone timing a mover (the others time
windups and ttls, which run on `worldNow`). Process fix: gates-and-probes item 8 now ends with that sweep's command, to
run when a spec's wait goes red on a slow runner.
