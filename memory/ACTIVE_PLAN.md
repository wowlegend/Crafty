## CURSOR — 2026-12-13: RESUMED (Kevin lifted the 2026-11-01 pause; DECISIONS item 595)

The cursor only: the command session's live task table and the next step. Open work lives in `memory/registry.jsonl`;
live state (CI on main and HEAD, open PRs, unmerged worktrees, the deployed sha) is `cd frontend && npm run orient`.
This file's history is in git: `git log -p -- memory/ACTIVE_PLAN.md`; the last full version before the cut to a
cursor is `git show 2fef2f32:memory/ACTIVE_PLAN.md`. Every open item the harvest rules extract from it has a registry
row; a keyword read of the older cursors found two more, now rows too. A full read of that history was not done.

**Governing:** Kevin's standing principle (DECISIONS 2026-10-28 item 14; `CLAUDE.md`): nothing is locked, full
autonomy, Kevin reviews one page, the Command Record (`docs/superpowers/command-record.html`, published at
https://claude.ai/artifact/AdWhiwq9utxaUdUQBEcfCA).

**Resumed for Kevin's own asks (2026-12-01 on):** the dependency refresh, the creature roster and the WebGPU renderer
(row T24 below; STATUS section 3). The First Night and the rest of the paused work below still resume from where it
says.

**The pause (Kevin, 2026-11-01 ~16:55Z):** "when v1 is ready, run it on chunks 5 and 6. and then land all and wrap up
the currently ongoing crafty works. then Crafty works to take a natural pause." So: no new lane starts. What was in
flight has landed on main `39786876` (L13 part 2 as PR #82, W3-A PR C phase 2a as PR #83), and this cursor, STATUS,
the CHANGELOG and the Command Record are brought up to it by the records landing `land/2026-11-01`.

**Programme:** `docs/superpowers/plans/2026-10-28-crafty-sota-reset.md` ("The First Night"). Waves 1 and 2 have landed
except W2-M (sound, `LANE:W2-M`); W2-D's feats land with PR #138 (777). Wave 3: the dragon's first half and
all twelve audit lanes have landed; W3-A has landed PR A (the feedback grammar), PR B (six small fixes), and PR C's
phase 1 and phase 2a.

**Landing:** every lane is a PR, merged as `CLAUDE.md` "Landing" states (main merged in, CI once on the exact sha,
`ci ok` green, then a fast-forward of main). Lanes land in readiness order (DECISIONS 2026-10-28 landing item 10).

### COMMAND SESSION c54fc9b6 — LIVE TASK LIST. The Verify Gate reads THIS list.

Lane task tables live in their PRs and plans. T6 and T22 (done), and T11 and T14 (superseded) left this table on
2026-11-01; their registry rows carry `closedBy`.

| # | Task | State |
|---|---|---|
| T7 | iPad: WebKit probe of the PROD build, frames opened | lookbook iPad frames DONE (`docs/superpowers/masterpiece-2026-10/evidence`); `ipad-probe.mjs` itself still unrun (registry `ACTIVE_PLAN:T7`, backlog) |
| T23 | Deep audit follow-through: the critic's leads (healer, skeleton arrows, camera in rock) and the corners no hunter read | open, paused: the twelve fix lanes landed; what is left is the rows naming lane `ACTIVE_PLAN:T23` |
| T24 | The dependency refresh Kevin asked for on 2026-12-01 ("update all", then "get them all merged"; DECISIONS 2026-12-01 parts 1 to 5) | merged on green CI and deployed: PR #91 the build tools, #92 the mesher and the offline service worker, #93 framer-motion 14, #94 the offline copy's last review fixes, #95 the engine bump (main cb494ebe, 2026-12-02, merged on Kevin's word ahead of his frames, item 562; registry `TRIAGE:engine-bump-frames`). The WebGPU renderer behind `?renderer=webgpu` (`TRIAGE:webgpu-renderer`), each step merged on Kevin's yes: step 1 PR #98 (item 563), steps 2 and 3 PR #101 (the shaders and the node post chain, items 567 to 581), step 4 PR #102 (the suite run a second time under the flag, item 582; main 855af771, live 2026-12-04 13:40Z); PR #103 the lost-device panel (main 40e697ba); PR #104 the world hold's drawn frame and the Talents stall's CPU profile (main b51ce763, live 2026-12-04 16:15Z). Next, before step 5 (the default) can be asked for: a lost WebGPU device now gets the save-and-reload panel (59d09b78, item 584), so `REVIEW:webgpu:context-restore` (drawing again with no reload) is LOW and deferred; the retry-only cases under the flag (`REVIEW:webgpu-step4:retried`); `REVIEW:webgpu:low-tier-bloom` closed by item 585 (the node bloom costs about what the WebGL low tier's does); the shafts' blur now spreads the sun as far as GodRays' does (item 586; it was about 17 times wider), its frames still `TRIAGE:webgpu-shafts-frames`; step 5 itself needs Kevin's frames on his devices (item 583); feedback-grammar's slow and stall-blind cases fixed (item 588, merged, main 1b1dcf8); dusk-warning and hud-at-rest, red on that sha's WebGPU run, now wait on the page's own ticks and frames (item 589, merged, main 4a6e028d); combat-stance's chase staging and ember's night aim fixed and ore-glow's time measured (item 590, merged, main 5802f3a); heavy-melee and light-script fixed (item 591, merged, main 81d7a48); place-clear-of-player draws at a quarter size and reads the old save's block in the page (item 592, `REVIEW:webgpu-step4:melee-light-place`, PR #113, merged on Kevin's word, main a0b7165); windup-chevron holds the world to its last read and light-pool reads each cast in the page at a quarter size (item 593, `REVIEW:webgpu-step4:chevron-light-pool`), PR #114 merged on Kevin's word (main 48be8807, its WebGPU run green on all 8 shards); lookbook-seam, hud-ticker and renderer-webgpu wait in drawn frames and forge lets W go a step early (item 594, `REVIEW:webgpu-step4:seam-ticker-forge-renderer`), PR #115 merged on Kevin's word (main bc5386ac); main's WebGPU run on it was green in all 8 shards, and place-clear-of-player's row closed on two first-try main passes, an in-page keyup tried and reverted (item 598). PR #118 landed that (item 598). The five specs that run retried: forge, quest-text and light-script fixed in PR #121, light-pool's program drift is `REVIEW:webgpu:light-pool-program-drift`, ember a page stall (item 601) |
| T25 | The world Kevin asked for on 2026-12-13 ("immersive, expansive and never-ending, like a real world like Zelda"; he picked "Smooth land") | World W1 (mountain ranges past the home valley, a 2.6 km horizon) and W2 units 1 to 4 (smooth natural ground behind `?ground=smooth`) land in PR #126 (DECISIONS items 642 to 650). Smooth ground became the default in PR #132 (items 751 to 753; `?ground=cubes` keeps cubes), with the dragon's smash fixed for it. Biome regions about a kilometre across in the wild land in PR #139 (items 755, 756). Rivers to the sea, landmarks seen from 2.4 km and shaded hollows with seam-free light in PR #140 (items 757 to 760). Real-GPU frames of the wild lands, the smooth-ground build-speed gate, river valleys with no walls, smooth steep slopes, thinner far haze and the far land wound to face the sky (it drew only back slopes, so the far sea showed as sky) in PR #141 (items 761 to 767). PR #141's frames showed blue far water and rivers in their valleys (both rows closed). The WebGPU renderer's valley mist, the far sea at night, smooth far hills and smooth ground's paint no longer repeating every metre in PR #142 (items 784 to 788). PR #142's frames show the cliff on `wild-vista-0.30` with no metre grid under both renderers (row closed), and its WebGPU look log showed the sky dome, sparks and outlines never drawn under the four-target TRAA pass: they draw again in PR #144 (items 789, 790). The land round the Hearth eases into the pad and the buildings' terraces, with no step a marcher cannot climb and no tree within 6 m of the pad (items 825 to 827). Next: judge that PR's WebGPU frames for the blue sky and clouds, then `REVIEW:world-w2:node-twin-projection` (a WebGPU frame matching WebGL) |

**Resumed 2026-12-13, in Kevin's order** (DECISIONS item 595): the WebGPU tests still failing (another thread), then
W3-A from N5 on a branch from main (`feat/w3a-first-night` is not on GitHub; phase 2a is on main), then the other HIGH rows.
Where each resumes:
- **W3-A, the First Night** (`LANE:W3-A`, branch `feat/w3a-first-night`, task script
  `docs/superpowers/plans/2026-11-01-w3a-first-night-tasks.md`): PR C stopped after phase 2a. Next units in order: N5,
  then N6a, V2, U3, B1, R1 and J1. N5 carries the beat (b) wave-identity fix and the two sector notes (a flagged sector
  that finds no land; a widened sector beside the land wave), all in its "Owed with N5" and "Also owed with N5" blocks.
- **L13, the stuck-in-solid remainder** (`LANE:L13-stuck-in-solid-remainder`): part 2 landed; one row is open,
  `REVIEW:l4:gate-reach-round1`, on two halves no gate pins from above: a spawn wait of 3.3 s and a resume hold of
  6.5 s still pass every spec.
- **The sovereign review tool** (AB lane; Crafty's command session owns its shape), not paused: Kevin asked that v1,
  once ready, run on chunks 5 and 6. v1 is in its review rounds in a separate workflow; its runs on 5-render and
  6-audio-scene-rest are pending (registry `AUDIT:replica-1101:chunks-5-6`), and their findings land in their own small
  landing. With that, the wrap-up is complete.

**Landed, PR #123** (items 653 to 703): the First Night's beats and lantern, the shrine relight, Pike's quest spine,
the dragon's slow-mo kill and its returns, the first minute, J1 on the macOS GPU. **Landed, PR #133** (items 711
to 734): the played night tuned on J1 (marchers go for the brazier; night 1 in pairs; the flame drains; the Hearth's
calm turns the day's hostiles away), the rout at a respawn, E1 on the macOS GPU. **Landed, PR #137** (items 736
to 750): night 1's survivors released to the day so night 2's captain is placed, pairs 24 s apart, tougher later
waves, skeleton arrows stopped by terrain, the dragon's lava reach and hit direction, the healer's heal only in calm.
**Landed, PR #138** (768 to 783; its first CI caught a roar held through a hitstop never forming, fixed by
96001fa7): dragon fire by tier, an ally's dragon kill paid, a fresh store full
at level 1's caps, the Aspect verbs on the play clock (a pause holds them, a hitstop does not), chest blades owned at the
Forge, waves 2 and 3 at 2.4, the dive-bomb flight gate, touch panels open on the click, Forge armour from the night's
drops and the merchant's loot buy-back, and eight skill feats from the verbs (Survivor retired); then (778 to 783) the
dragon flight e2e, the heavy-chain gate, the chest panel on a landscape phone, prepare keeping a branch's one-sided row
edit, the horn sending the day's distant hostiles off with night 1's pairs 28 s apart, and the registry refusing
escaped Unicode. Z is done. **Landed, PR #143**: seeded game rolls (`?seed=`), `land.mjs unfold`, the seed 2 stall
west of the Hearth. **Landed, PR #146**: every attack reaches the dragon. **Landed, PR #148** (items 841 to 851):
night-1 pairs from opposite bearings, the dragon's decals on the ground, the roar camera clear of rock, knip in
`prepare`, lean and blind rules specs, stepped-time walks and climbs, the frame and CPU readouts, wave 1 at 1.6.
**Landed, PR #152** (items 852 to 855): a quarter of flame after 9 marcher-seconds, J1's `pressure.brazierSec`, and
the slow-CPU rerun reading a run cancelled at the cap and a log past its colour codes. J1 held both takes whole on
three heads in a row (`j1-engaged-spread` closed). **Landed, PR #160** (decisions.d 2026-12-20-crosshair-names-the-click.md, 2026-12-20-flame-drain-stays.md): the crosshair names the
click (a red X over a mob, a gold ring on a full chest, the outline aside over a mob); the flame's drain stays (ten takes
held, the closest 33 of 36; `REVIEW:first-night:flame-douse-margin` closes when #158 lands). **Next for W3-A:** `REVIEW:ci:shard-headroom` (a blind page still reads
76 to 82 % native time, so it is not drawing; #154 adds Chrome's split by script, style, layout and other, item 856:
read it on the next slow retry); `REVIEW:v2:dragon-real-gpu-look` (#156's Mac frames, item 857: the dragon does not read on a
dark sky in any pose, its red ground marks do; lighting the arena, `W3B:dragon-unit9-arena-stage-lit`, is the graphics thread's); `REVIEW:w3b:roar-ring-hidden-by-terrain` (the dragon's
red rings on uneven ground, read on the dragon look frames).

**Earlier next:** W3-A N5 (item 602; the siege runs, marches and is heard) N6a (item 603; the captain's kill rushes the
night to dawn) V2 (item 604; health on calm) and U3 (item 605; the siege and the cold Hearth on the compass) land in PR #119 with the landing fixes (item 607); B1, R1, J1,
N1, N2, N3, N6b and D2 (the cold Hearth and its kindle) are built on `w3a-b1` and land next, then N7, H1, D3, L2/L3, N8,
S1, E1 and N9. The look (storybook voxel, V1-V6) and the visual quick wins
are the graphics lane's; land the review tool's chunk 5 and 6 findings
when they come. Each lane brief names a lane-private scratch directory
for every file it writes and then reads (AB episode 1224), and a lane reports leftover processes read-only; the sweep
is the command session's (DECISIONS 2026-11-01 item 536).
