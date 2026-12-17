## 2026-12-17 (the look judge calibrated, the last flaky tests) — [LOOP] the coordinator's next round after PR #125 (items 2 to 4 of its report)

D+1. **The look judge reads the median of the paired changes, and names a frame only past its own measured noise.**
Fourteen look.yml runs on unchanged look code (6 on 2026-12-17, 8 on 2026-12-13, compared only within a day) are the
noise floor. The old rule compared the PR's median over all its valid frames with main's median over the paired ones;
which frames each run kept moved that difference as far as -0.042 with nothing changed, against a tolerance of 0.05,
so an unchanged PR could be refused. The median of each frame's change against its own twin moved at most -0.023, so
the 0.05 tolerance now has twice the noise as margin. Per frame, CLIP's score swings with the live world: coast at
dusk by as much as 0.53, the forest edge and the snow terrace at night by 0.34 to 0.38, while the eye-level frames
move by 0.02 to 0.19; at a flat 0.12, 123 of 2190 same-code comparisons were named. Each frame's worst same-code drop
is now in `look-reference.json` (`frameNoise`), and a frame is named only past that plus 0.05. The statistics needed
no change: across the 14 runs no defect flag (crushed, blown, noisy) fired, and the largest noise reading was 0.0072
against the day limit of 0.009. Reflection: the tolerance was set from one run, and the runs to measure it had
already been published by the judge's own sheets (`refs/look/*`); reading them took one script. The process fix is the
`frameNoise` table itself, which says which runs set it, so the next calibration reruns that script on newer sheets.

D+2. **The look job shoots a WebGPU arm beside the WebGL frames when the Mac runner has a WebGPU adapter.** The runner
probe asked for WebGPU on about:blank, which is not a secure context, so its "navigator.gpu absent" said nothing about
the runner. It now serves its own http://127.0.0.1 page and asks twice per candidate: with its usual flags and with
the arm's (`--enable-unsafe-webgpu --ignore-gpu-blocklist`, `_lookbook.mjs WEBGPU_LAUNCH_ARGS`). When a real adapter
answers (not the fallback, not SwiftShader), look.yml shoots the eye and hero sets again under `--renderer webgpu`,
judges them report-only against main's WebGPU frames, and publishes them as `frames-webgpu/` in the look sheet. The
gating set is pinned to `--renderer webgl`, so the WebGPU-default change (PR #128) cannot swap what main's baseline
means under the judge; and the lookbook refuses (exit 3) a run that drew on the renderer it was not asked for,
including WebGPURenderer's WebGL 2 fallback. Report-only because the WebGL tolerances were set from 14 runs (D+1) and
this arm has none yet; it gates once it has as many. Reflection: the probe's "absent" was read as a fact about the
runner for four days when it was a fact about the test page; a probe now records `secureContext` beside each answer.

D+3. **Look sheets older than 60 days are deleted weekly, keeping main's last ten.** Every look run pushes about 2 MB
to `refs/look/<sha>` and no ref is ever collected. `look-prune.yml` runs `scripts/ci/look-prune.mjs --apply` on
Mondays; a sheet whose date cannot be read is kept, since a deletion cannot be undone. Sixty days covers a PR's life
and the two weeks D+1's calibration read.

D+4. **Two of the last flaky tests were not the tests.** ember.spec.js 'X spends it' read the fuse's progress in a
second page round trip after holding X, and the fuse channels for only 1.4 s, so a slow runner saw it already spent;
the spec now waits for the channel and binds the third zombie in the same evaluate. Regen under WebGPU passed on main's run. Ore-glow
is not settled: its 8.4 minutes on PR #129 came with a starved runner (every spec slow, a shutdown signal), but on
this PR's own first run, with no game code changed and the rest of the shard at speed, its drawn frames took 7 to 12 s
each against 0.5 s on main's run, both tries passed its 480 s and the shard hit its 35-minute limit. Its row stays
open with both readings, and no limit was widened. Reflection: "a starved runner" was concluded from one run and
written into this record before a second run could disagree; the second run did. A slow-test diagnosis now waits for
two runs that agree before it closes or explains anything.

D+5. **The look judge finds main's frames after a fast-forward landing.** PR #125 landed by fast-forward, so main's
push run had the same head sha as the PR's last run, which had already published `refs/look/1e6f2b5c`; main's publish
was rejected, the run failed, and the baseline query (newest *successful* main push run) then found none, so this
PR's first run was judged without a baseline. Every landing through land.mjs is a fast-forward, so this would have
recurred on every one. Publishing now keeps an existing sheet for the same sha (same code, same frames), and the
baseline is the newest completed main push run that left a `look-frames` artifact. Reflection: the judge's first
main run was never read after it landed; the PR's own first look run read "no baseline" and that line was the alarm.
