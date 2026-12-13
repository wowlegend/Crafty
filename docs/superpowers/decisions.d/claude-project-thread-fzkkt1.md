## 2026-12-13 (real eyes: every visual change is shot on a real GPU and judged) — [KEVIN] "Graphics, visual beauty, UI, anything visual is top most important" and "Don't wait for anything that really needs my manual steps"

D+1. **Every PR that touches what a player sees gets lookbook frames shot on a real GPU in CI, for free.** The cloud
     sessions and the Ubuntu runners have no GPU, so V1 (item 600) and every look change before it landed unseen, and
     the only real-GPU frames were Kevin's own runs on his Mac. Measured on every free GitHub-hosted image that might
     have a GPU with the new `frontend/scripts/visual/runner-gpu-probe.mjs` (run 49135147001): macos-15 and macos-26
     (Apple M1, virtual) give Chromium in new headless "ANGLE Metal Renderer: Apple Paravirtual device", and a 1 GFLOP
     fill frame takes 9.2 ms there against 145-178 ms for SwiftShader on the same machine, so it is a GPU, not a
     renderer string; ubuntu-24.04-arm and windows-2025 give SwiftShader; macos-14 was cancelled by GitHub. macOS
     minutes are free for a public repository. `.github/workflows/look.yml` builds the production bundle on macos-26
     and runs `lookbook.mjs --targets chromium-1280x800 --sets eye,hero --tier high`; the lookbook already refuses a
     software renderer (exit 3), so an image that loses its GPU fails loudly. First run (49136270603): 14 valid frames,
     renderer hardware, no console errors. A self-hosted runner on Kevin's M3 Max stays an option he can add (it would
     shoot at his real tier and DPR); nothing waits on it. WebGPU on the runner is unmeasured: `navigator.gpu` is absent
     on about:blank, which is not a secure context, so the probe cannot see it there (registry row below).

D+2. **A look judge scores each run against the storybook board and main's last frames, and `land.mjs finish` waits
     on it.** `frontend/scripts/visual/look-judge.mjs` (pure half `_lookJudge.mjs`) gives each valid eye and hero frame
     OKLab statistics (lightness, contrast, chroma, crushed and blown shares, per-texel noise) and CLIP's zero-shot
     storybook score (Xenova/clip-vit-base-patch32 on the CPU through `@huggingface/transformers`, installed `--no-save`
     in the judge job only, which also brings `sharp` for the published sheet: about 750 MB with onnxruntime, so
     neither is a game dependency, and `.knip.json` lists both under `ignoreDependencies`). A PR regresses when the storybook
     median falls more than 0.05 against main's frames or a frame gains a defect its main twin lacked; one frame's
     score drop is named to read, not failed, since CLIP moves with the live world. The board itself is
     `docs/superpowers/specs/2026-12-13-storybook-look-reference.md` (in words: a public repo cannot carry other
     studios' screenshots) with its machine half `frontend/scripts/visual/look-reference.json`, calibrated on the first
     run. `look judge` is not a required check (a macOS queue must not hold every merge); `land.mjs finish` reads it:
     no run means not a visual PR, a running one waits (exit 3), a regressed one refuses until the PR carries
     `look:read`, meaning a session read the frames and recorded why the look stands. **Free routes only:** GitHub
     Models, the free vision model reachable with the Actions token, was retired on 2026-07-30; a hosted vision model
     (Claude, GPT, Gemini) needs a key and paid usage or Kevin's sign-in, so the semantic critique is the landing
     session itself reading the frames, which costs nothing extra.

D+3. **The frames reach a cloud session through a git ref, not an artifact.** A cloud session cannot download Actions
     artifacts (their storage host is outside its network) but can fetch from GitHub, so the judge job commits a small
     sheet (800 px JPEG frames, about 2 MB a run; the verdict; the renderer probe) to `refs/look/<head sha>`, a ref
     outside `refs/heads` that triggers nothing and is never rewritten (`frontend/scripts/visual/look-publish.mjs`).
     A session reads it with `git fetch origin refs/look/<sha>` and `git show FETCH_HEAD:frames/<file>.jpg`, and looks
     at the image. `game-code.md` (Looks) now sends a session with no GPU there instead of leaving the frames as a row.

D+4. **The lookbook pins the game's tier and judges an eye frame's clock when the frame was held.** On the runner the
     game booted at `low` (3 cores, `selectTier`) at DPR 1.25, so its frames judged a look Kevin's Mac never draws;
     `--tier high` calls the seam's new `pinTier`, which sets `tierPin` in the store, and `setQualityTier` does nothing
     while a tier is pinned (boot pick, governor step and hooks alike). And 11 of 12 eye frames were invalid for "clock
     at 0.3125, asked 0.3": `shootWithChrome` holds the page's frames for its four screenshots, about 5 s on the
     runner, while the store's clock counts on, so `after` was read 5 s past the frame. `eyeShotVerdict` now judges the
     clock at `before`, the instant the frame was held; everything else stays judged at `after`. The gate case that
     asserted a drifted `after` changed to a drifted `before`, for that reason.

D+5. **Reflection (RSI).** Visuals were declared first, yet the loop that judges them had no eyes: every session that
     could not shoot frames wrote "frames owed" into a row and moved on, and nobody asked whether a free machine could
     shoot them, because the runner's GPU had been assumed absent rather than measured (the 2026-10-27 note in
     `lookbook.mjs` measured Kevin's Mac only). **Process fix, in this PR:** the probe is a script and the measurement
     is this item; `look.yml` runs on every visual PR; `land.mjs` will not land a regressed look unread; `CLAUDE.md`
     says no look lands unseen. And the GitHub Actions free pool (20 jobs, five of them macOS) is shared with the 16
     e2e shards a PR starts, which held this probe in the queue for about 25 minutes: a look run waits behind e2e.

D+6. **What the first high-tier frames show (run 49137949937, `refs/look/f4cd3d5c`, read by eye).** All 28 frames
     valid at tier high on Metal. V1 holds: block faces read soft and painted, with no magnified pixel grid. The rest of
     the board is still far: the first-person hands are two orange box arms that fill about a third of every eye frame,
     trees are cube trunks under cube canopies, and the at-rest HUD carries a stack of three toasts, a quest pill, a
     compass bar and a nine-slot hotbar. CLIP scored those frames 0.86-0.99 "storybook", so it catches a look getting
     worse, not a look being wrong: the session that lands a visual change still reads the frames, which is why the
     sheet exists. The hands are V2's (`REVIEW:storybook-voxel:v2-authored-characters`) and the clutter V6's.
