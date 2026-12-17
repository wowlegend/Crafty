## 2026-12-17 (main's WebGPU e2e failures after WebGPU became the default) — [LOOP]

D+1. **start-before-built draws a quarter-size canvas under `?renderer=webgpu`, and the e2e-under-WebGPU workflow now
runs when the spec changes.** On main e39a0ea3 (run 50064636125, shard 7) it failed 3 of 3: once the world built, the
page fell behind the headless shell's pointer flood for 32 to 59 s (at most 30), at about 1.4 s a frame. That run is CI
forcing three's WebGPURenderer onto its WebGL 2 backend on a software GL, a path no player takes (rendererBackend.js
draws with the WebGLRenderer without a hardware adapter), and the spec reads no pixel, so the canvas size is load, not
subject. The WebGL arm keeps the suite's cap, where its thresholds and mutation proofs were read (items 370 to 378);
nothing in the five arms changed. Of the newest main run's other failures, shrine-hold and captain-dawn-respawn are the
First Night lane's (#133), so this lane's duplicate shrine-hold fix (PR #135's first commit) was reverted on the branch.
Registry REVIEW:webgpu-step4:slow-frames stays open until the spec passes there with no retry. Reflection: two lanes fixed
the same spec within the hour because a failure on main had no owner recorded where both looked first; the process fix
is item 00 of `.claude/rules/gates-and-probes.md`: before fixing a spec that fails on main, list the open PRs whose files
touch it (a one-line `gh api` loop there) and leave it to one that does.
