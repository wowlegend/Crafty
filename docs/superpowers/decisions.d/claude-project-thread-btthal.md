## 2026-12-13 (W3-A B1 to D3) — [LOOP] the beast held in view, the lend, groups at the door, the cold Hearth, the siege on the build, the flame, the dawn

D+1. **B1: the beast form is held in third person, not revealed and dropped.** The roar's reveal used to pull back for
     1.2 s and return to the eye for the rest of the form. Now, at the reveal's top, a boom holds behind the body until
     the form ends, then returns in 0.3 s (`game/transformCam.js`: reveal, held, return). The boom keeps the camera's
     own yaw and pitch, so mouse look and the crosshair work; one ray a frame pulls it short of a wall. The player's
     point moves off the camera onto the body (`game/playerPoint.js`), read by the tracker, the orbs, the loot magnet
     and the spawner, so a camera behind the body moves nothing in the world. Why: the form the player just became was
     never seen again. Beat (c) gates.

D+2. **R1: the Hearth lends the roar once, on night 1's third wave** (`night/hearthLend.js`): with the roar learned, the
     Hearth lit and the bar not full, the bar fills and "The Hearth lends you its fire. Hold R." shows. Asked on wave 3's
     first placement, once a night. Why: the first night's climax should be the beast, and a new player's bar is rarely
     full by then. Beat (h) gates.

D+3. **J1: the scripted night (`scripts/visual/first-night.mjs`) runs on every night PR on CI's software GL**, beside the
     awaiting beats, with its report in the log; not required. It waited on a machine with a GPU. Its verdict (does the
     night read as a siege to someone who has not seen it) is still owed: `REVIEW:w3a-first-night:j1-verdict`.

D+4. **N1: the encounter table** (`night/encounters.js`, `pickEncounter`): rows on the post-Cut roster, tier scaling,
     elites from tier 2, the hostile bias kept meaningful by two passive night rows (nights 1 to 3 read 0.927, 0.942,
     0.957 against the per-type pick's 0.926, 0.941, 0.955). **Deviation:** the creature roster keeps its own pick by
     the lands of a column, ahead of the table, so the table picks per anchor, not per column.

D+5. **N2: one door for every mob** (`systems/spawnMob.js`): a caller that names a source meets one 3-a-second budget,
     the cap (`siegeParams` at the player's tier; it now bounds the boot ring, which had placed 20 against 16), the
     ward (no ambient or boot hostile within 16 m of a lit light) and a 64-entry log. **Deviations:** the boot ring is
     capped but not budgeted, since it fills an empty world once; the kindle source admits hostiles, with a 32 m calm
     zone around the cold Hearth instead (D2); elites only at tier 2 and above.

D+6. **N3: the world's mobs arrive in groups from the table** (`night/groupPlacement.js`, published as
     `store.ambientGroups`): leader first, within 3 m of the anchor, through the door. **Deviations:** before the night
     chunk arrives the per-type pick still runs, so a boot ring that runs first stands singles; a group that waits a
     tick takes the tier of the anchor it is placed at.

D+7. **N6b: an elite cannot be bound and pays its rank's XP** (`game/eliteRank.js`, `allegiance.js canBind`). The snare's
     filter in `Components.jsx` has no unit seam; the converter refuses an elite under it either way.

D+8. **C0b: the spell effects move out of the boot chunk** (`render/magicWand.jsx` keeps the wand; `spellVfx` loads on
     demand, marker `crafty:spell-vfx`): index went from 651.7 KB to 641.4 KB, the room D2 to D3 needed under a ceiling
     that does not rise. A cast before the chunk arrives draws nothing and still deals its damage.

D+9. **D2: the Hearth starts cold, and the player kindles it.** A new world's Hearth is unlit (`prologueFlags.js`); G
     within 3 m lights it (`night/kindle.js`, through `talk.js`), with Pike's line and the brazier's light; hostiles keep
     32 m off a cold Hearth (`KINDLE_CALM_M`). **Deviations:** the Pike and healer lines live in `NIGHT_STRINGS` and
     their callers await `loadNight()` (this supersedes the task script's `i18n/strings.js` plan, which would have put
     them in the boot chunk); a world made through WorldManager and a failed load both start lit, so no old save meets a
     cold Hearth; the kindle's voice borrows the dawn chime. Beat (a) gates.

D+10. **N7: the siege remembers the player's build.** `world/blockRecord.js recordPlaced` keeps placed blocks in order
     (delete then set, so a re-placed key is newest); `night/buildMemory.js buildAnchor` gives the centroid of the newest
     48 placed blocks within 12 m of each other, 6 at least, within reach of the Hearth. The director reads it at
     nightfall and at each wave's launch, and marchers aim at the nearer of the lights and the build. **Deviation:** the
     module lives in `night/`, not `game/`, and the ordering is in `placeAtHit.js` through `blockRecord.js`, not in
     `Terrain.jsx`. Why: a siege that ignores what the player built makes building pointless on the one night it counts.

D+11. **H1: the Hearth's flame drains while marchers stand at it, and relights.** `night/hearthFlame.js`: 1/60 a second
     per marcher within 3 m, shown in quarters, the store written only when the quarter changes; at 0 the Hearth is
     doused, with its line; G within reach relights it, only when calm. **Deviation:** a director-level unit test drives
     it in place of the task script's e2e. Whether the drain earns its place, kept or cut, is owed on two lived nights:
     `REVIEW:w3a-first-night:h1-flame-verdict`.

D+12. **D3: the dawn pays off** (`night/dawnPayoff.js`, on the dawn event): the Hearth's line (held or out), a swell, a
     flare of sparks at the brazier, every hostile within 40 m sent out to 56 m (each march target cleared after 8 s only
     if unchanged), and 2 s later the lantern hint. **Deviation:** the Hearth's lines are not `notice.dawn*` keys and the
     lantern line waits 2 s, because beat (e) counts exactly one `notice.dawn*` line, the dawn reward's. Beat (e) gates.

D+13. **Beats (b) and (d) read the world's clock, not the wall's** (PR #119's second CI run). After main's painted
     tiles merged in, CI's software renderer stalled for seconds at a time: (d)'s 7 s of wall readings ended after 2 to 3
     s of world time, and (b)'s marchers stepped almost nothing in 15 s of wall. (d) hits and reads in one page task
     until the span of world time has passed; (b) reads every 5 s of the world's stepped time (each frame's advance,
     capped as every mover's step is). No threshold or timeout changed.
     **Reflection and process fixes.** Three gaps found while landing, each fixed where it bit: (1) `land.mjs prepare`
     said "Conflicts:" over an empty list when the merge was clean but a hook refused its commit, and the commit hook
     asked a merge for mutation proof of gate edits it only carried in from main: prepare now prints the hook's
     verdicts, and a merge owes nothing for a file exactly as the merged-in branch has it (item 607). (2) prepare
     renumbered `item D+1` only in Markdown and JSON, so #119's N5 citation stayed `D+1` in `lights.js`: it now
     renumbers citations in code comments too, never a bare `D+1`. (3) Making room under the boot ceiling took a scratch
     source-map script; it is kept as `frontend/scripts/dev/boot-bytes.mjs` (bytes per source file in the boot set,
     no new dependency). The timing lesson: a beat that times gameplay in wall seconds measures the renderer, not the
     game; `.claude/rules/gates-and-probes.md` should say so, and does from this PR.

D+14. **A cut in the sky is the game clock jumping, never the sky's own lag** (supersedes the lag snap in
      `render/skyClock.js` that item 492's rush rate scaled). Beat (e) failed PR #123's required shard 3 three times:
      the sky moved 142 units in a 0.30 s frame and 139 in a 0.09 s one. CI's software renderer draws the rush at
      0.3 to 0.6 s a frame, each stepped by the 0.25 s cap (`game/frameStep.js`), and its 1 s interval fires late and
      then on time; the sky fell more than two rush ticks behind and the old rule, `gap > 2r`, snapped to the clock.
      On a slow phone that is a visible jump of the sunrise. Now `followSkyClock` keeps the game time the last frame
      read (`seen`): it snaps only when the clock itself moved more than two ticks in one frame or went backwards
      (setTimeOfDay, a load, sleep), and pans any lag back at no more than twice the rate. Gates in
      `src/render/skyClock.test.js`: a 0.6 s-frame rush with two ticks in one frame never cuts (red under the old
      snap), the pan back is capped at twice the rate, and two ticks and a unit in one frame still snaps.
      The rest of the 15 to 17-unit reads were the e2e's: it timed each frame by the page's own rAF read, and a frame
      drawn after the read in one page tick and before it in the next put two drawn frames' pan into one page frame's
      time. `readSkyLight` now returns `drawnAt`, the time Atmosphere ran the frame, and beat (e) times frames by it.
      Reflection: two pushes went into explaining the 15-unit reads from the test's side before the shard's own log,
      which held the 142-unit snaps, was read. Process fix: read every failing shard's error lines, not only the
      awaiting job's, before choosing which side to fix.
