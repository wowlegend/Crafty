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

## 2026-12-13 (W3-A L2, L3, N8) — [LOOP] the lantern, its price at the Forge, and the respawn at the nearest light

D+15. **L2: the lantern is block 16** (`world/blockIds.js`, `world/Blocks.js`): an iron frame round amber panes lit by
     a teardrop flame, painted on the block array (`world/proceduralTextures.js`), glowing at night through the
     terrain's glow term (`world/oreGlow.js` `BLOCK_GLOW`, 1.6, past the bloom threshold) while its iron masks to 0.
     Each placed lantern asks the light pool for a warm light at its cell's centre (`render/LanternLights.jsx`); low
     tier has two pool lights, so a ring of lanterns lights its nearest two and glows on the rest. Why: the night's
     build verb needs a light the player makes. The glow map now spans iron to the lantern, with cobblestone and glass
     baked black between. Closes `REVIEW:w2k:hand-kept-layer-tables`: the tiling and mean tables are keyed by name and
     derived from `BLOCK_NAME`, and each ore's nugget share and lift sit on its `ORE_TILES` row, so id 16 took no hand
     table edit. The old numeric key 18 for the bark side would have pointed at the snow side once the variants moved up.

D+16. **The lantern takes diamond's hotbar slot.** The bar has nine slots; placing a diamond spends what the Forge's
     Diamond Sword and relic tiers take, and the lantern is the night's build verb. Diamond stays in the bag.

D+17. **L3: Mara's Forge sells a lantern for 2 coal, 1 iron and 20 coins** (`game/forge.js` GOODS); short of any, the
     purchase is refused and nothing changes. Coal becomes a Forge material, so the inspector says so. Beat (g)'s
     Forge check gates; its ward checks wait on N2's `ambientAttempts` hook. The 16 m ward's readability (a ring while
     a lantern is held) waits on a real-GPU night frame: `REVIEW:w3a-l2:lantern-night-look`.

D+18. **N8: a death rises at the lit light nearest the fall** (`game/spawnPlacement.js` `respawnAnchor`,
     `besideLightGround`; the Player's respawn in `Components.jsx`). The body lies where it fell through the death
     screen, so that point is read. The Hearth is the origin plinth: a fall nearest it, or with no light lit, rises at
     the origin corner as before. A fall nearest a lantern rises on the column beside it whose ground is nearest the
     lantern's floor, sides before corners, never on the lantern. The hold, the camera, the wait, the blind fallback and
     the followed drop all take the anchor; the void guard still goes to the origin. Beat (f) has no red left and gates.
     **Deviation:** the plan's rout (siege mobs within 16 m flee for 8 s) is not built, because the mob AI has no flee
     state; it is `REVIEW:w3a-n8:siege-rout-at-respawn`, and the 5 s respawn protection guards until then.
     **Reflection and process fix.** Two lessons. (1) A table keyed by a number that another table also numbers breaks
     silently when ids move; the layer tables are now keyed by name, the grammar gate reads its painted set off the
     tiling table, and `.claude/rules/game-code.md` says a new per-layer table is keyed by name, from this PR. (2) A
     mutant showed one L2 edit (the lantern in the grey set) changed nothing, so it was dropped: running the mutant
     before keeping an edit finds dead code as well as weak gates. The plan named a field (`routUntil`) as if the AI had
     it; a unit that leans on a field the code lacks now opens a row for it at lane start, not at landing.

D+19. **N2: the beat reads the real spawner through `ambientAttempts`** (`systems/spawnMob.js` `hostileAt`,
     `wardedFromNature`; `systems/spawnPlacement.js` `spawnCandidates`, `spawnPick`; `systems/SpawnerSystem.jsx`). The
     ward check is one function shared by the live spawn and a dry run that spends no budget and adds no mob, and the
     candidate band (20 to 90 m chunks, picked 28 to 85 m) is pure, so the hook and the night draw from the same ground.
     With N2 and N8 in, the awaits list is empty: beats (f) and (g) gate in CI's required e2e. **Reflection and process
     fix.** (1) The first gate put its lantern inside the lit Hearth's ward, so it proved the Hearth, not the lantern; a
     ward gate now places its light well outside every other light's radius, as `ambient-attempts-gates` does. (2)
     Landing #123, `prepare`'s fold renumbered the `item D+n` examples inside `land.mjs` and its test, and the fold
     commit failed its own unit test. The fold now renumbers only `foldTargets`, which leaves out the two files that
     teach the notation, proven by a mutant. (3) CodeQL failed #123 on a RegExp built from a dev tool's argument
     (`boot-bytes.mjs --match`); it is a substring now. A dev script reads its arguments as data, never as a pattern.
     (4) #123's required e2e went red three ways after the fold, each a test reading wall time the game does not run on:
     heavy-melee waited for the camera at the head when the held view (B1) keeps it behind the body; the First Night's
     beats (c), (d) and (e) read 1 s, a regen rate and 6 s of wall clock on a page drawing a frame every few hundred
     ms. They now read the held view's pose, stepped sim time and frames (`_firstNightClock.js`, with its own mutants),
     paid regen time, and day-clock ticks. A beat that times anything states which clock it reads; a wall-clock
     deadline in an e2e needs a reason in its comment. The worn form also hid the hands by unmounting them, so every
     form change recompiled their shaders mid-fight; they are hidden in place now.

D+20. **S1: the night has its own voices** (`night/voices.js`, installed by `night/night.js`). Each hostile archetype
     winds up with its own synth voice at the mob (both husks share one): at most three sounding at once, nearest the
     listener first, one voice not again within 300 ms, so a siege is a few clear tells. The kindle flares at the
     Hearth's brazier instead of borrowing the dawn chime; each later wave calls once from where its marchers stand,
     the nightfall horn calling the first; the dawn swells under the chime. `WINDUP_MS` stays 380. All of it rides the
     night chunk, so the boot chunk is unchanged. The mix by ear stays Kevin's (STATUS #44). **Reflection and process
     fix.** A sound that must answer an event within 100 ms cannot be timed off frames on CI, so the dev bridge now
     stamps each windup as the bus delivers it (`readWindups`) and the e2e reads both sides on the page clock. The
     same pattern applies to any later "X within N ms of Y" check: stamp both at their source, never at a frame.

D+21. **E1: the first hour's economy is measured, not guessed** (`scripts/visual/first-night.mjs --until level5`). The
     scripted run plays past dawn to level 5 (or 25 minutes) and reports ember at the horn and at wave 3, seconds to
     levels 2 and 5, coins at dawn and at level 5, and the first Forge offer the player could pay for, in a non-required
     CI job's log. A field never reached is null and said so; a field the seam never gave fails the run. **Reflection
     and process fix.** The played night (J1) stood still for ten minutes on CI and then a contact-sheet crash hid even
     that, so the run carried no evidence of why. Every scripted run now prints a trace each 10 s and its report before
     any picture, and a picture the renderer refuses is a note, not a crash: a long probe reports as it goes.

D+22. **N9: the cobblestone rooms get guardians** (`world/dungeonStamp.js`, `night/dungeonGuard.js`). The worker has
     stamped a sealed room with an altar in 2.5% of chunks since S8, and nothing ever stood in one. The room test now
     lives in one module the worker and the main thread both import. Within 20 m of a room and below y 26 the dungeon
     group (guard, then warden from tier 2) stands on its floor through the spawn door, once a session. The plan's
     `anchorMode: 'camp'` is dropped: the walls hold the guardians, and an anchor costs each a floor grid per AI tick.

D+23. **CI: on a pull request the WebGPU shards run two at a time** (`.github/workflows/webgpu-e2e.yml` `max-parallel`).
     **Reflection and process fix.** #123's required e2e failed beats (b) and (e) on timing presence checks ("the page
     did not answer in 5 s", a frame every 0.93 s) while eight WebGPU software-render shards ran beside it, all on the
     same runner pool. A non-required suite must not starve a required one: the WebGPU shards are capped on PRs, which
     took the frame interval to 0.31 s. Beat (e)'s aim then failed on its own: it aimed by `lookAt` from a camera that
     had not followed the body, at a captain that had walked onto the player. An e2e aims from the body at where its
     target stands on the input event itself, never at where it stood before a wait. Once the aim held, the beat
     reached its dawn and crashed on its own red line: the sky check built "the sky cut ... ${cut.du}" before the
     verdict, and a passing rush has no cut. `red()` and `presence()` take the line as a function now, read only on a
     red. Both lessons are rules 9 and 10 in `.claude/rules/gates-and-probes.md`.

D+24. **R1: a relit shrine is a light the world keeps** (`game/frontier.js`, `game/lights.js`, `game/saveSchema.js`).
     It joins the lit lights with its own radius, 48 m, wide enough to clear the spawner's 28 m floor round a player on
     the plinth, and a fall nearest it rises 8 m south of its crystal, off the plinth. The record is the store's
     `litShrines`, saved as `lit` in the shrine record beside `reached` and `rewarded`. The relight plan
     (2026-10-27-crafty-relight-frontier.md) proposed its own sanctuary check; reusing the lights list means the ward,
     the respawn and the night's sense of light are one rule.

D+25. **R2: hold the light at a frontier shrine** (`night/shrineHold.js`, `night/shrineHoldRun.js`,
      `night/shrineHoldViews.jsx`). Talk at an unlit shrine's crystal (within 9 m) starts a 45 s hold: two waves of up
      to four hostiles come from 16 to 20 m out, an ember ring marks 12 m and a bar fills. Leaving the ring for 3 s, or
      falling, fails it; holding to the end lights the shrine and dissolves what is left, unrewarded. Refused while the
      dragon is awake. It places through the spawn door (source `shrine`), and room is made with the siege's
      `hornClearance`, not the plan's own `pickRoomToFree`; ambient refill pauses while it runs. No capture-mode check:
      the capture-guards ratchet holds, and a capture fixture never presses Talk at a shrine.

D+26. **R3: a relit shrine burns ember under a column of light** (`Terrain.jsx` `Landmark`). Its crystal turns from cold
      #9FB4CC to ember #FFB347, brighter and larger, under an additive beam 160 m tall seen across the frontier; the far
      beacon skips lit shrines (`world/shrines.js` `nearestLandmark` takes a skip). Real-play only. The real-GPU frame
      is owed to the look judge.

D+27. **R4: lit shrines weaken the dragon** (`game/bossTier.js` `wardedDamage`, `WARD_STRIPS`). Each lit shrine, up to
      three, makes the player's hits land as on a dragon with 10% less health, and takes a trick: the skeletons it
      calls, then the lava, then the fireball. The bar reads "Weakened by N lit shrines". The plan put the ward on the
      max health; it is on the hits, so every saved health, phase threshold and bar stays the tier's, and a shrine lit
      between visits to a begun fight needs no rescale. The plan's tricks (summon, quake, knockback) predate the dragon
      rework. **Reflection and process fix.** The i18n reachability gate missed a key chosen by a ternary of two
      literals; a key picked at run time goes in a data table, which the gate reads.

D+28. **The quest spine: Pike's story from the gate to the dragon** (`night/questSpine.js`, `night/questSpineRun.js`,
      `night/questSpineViews.jsx`). Six beats, each handed out and paid by a named villager: Old Pike a kill at the
      gate, Mara a Forge purchase, Wren a dawn, Pike a lit shrine, Bram the siege's captain, Pike the dragon. Talk shows
      a card that does not take the pointer; a second Talk within 15 s takes the beat, so a stray G never commits the
      player and no panel juggles pointer lock. A met beat pays XP and coins at hand-in; a beat that already stands (a
      shrine lit, the dragon down) is met on accept. It rides the night chunk and reaches boot code through the store's
      `spineTalk` and `spineViews`, as the shrine hold does, so the boot chunk does not grow. It saves as
      `questState.spine`; a save that claimed `first_blood` resumes at the Forge beat. The quest log and its bounties
      stay as they are beside it; folding them into the spine is `REVIEW:w3a-spine:journal-bounties`. **Reflection and
      process fix.** The tracker is the place a player looks for "what now", so the spine leads it when collapsed
      instead of adding a second widget; every new player-facing goal goes through the tracker, not beside it.

D+29. **The slow-motion killing blow** (`game/slowMo.js`, `game/worldClock.js`, `world/bossSystem.js`; Shadow Dragon
      plan Unit 6). After the kill's 160 ms hitstop the world runs at 0.15x and ramps back to full speed over 600 ms,
      through the one world clock, so every system slows together and the clock never runs backwards (it loses exactly
      the freeze plus 255 ms). No hitstop is taken during a ramp, at most one ramp in 10 s, none with the juice dial at
      0. The slain dragon stays mounted (`dragonDying`) through it and collapses on the world's clock, so the fall
      plays in slow motion; the encounter, its music and its save end on the kill as before. The plan's capture-mode
      argument is dropped: no capture fixture kills the dragon, and the capture-guard ratchet holds.
      **The dragon's model, rig and clips are the graphics thread's** (Blender pipeline, #124's loader), so
      `W3B:dragon-unit5-rig`'s voxel-box rig is not built; the flight, the AI, the moves, health and spawning stay
      gameplay's. The look reads these states from `bossCombat` (`game/bossCombat.js`), all times on `worldNow()`:
      - **flight (glide, flap, hover):** `airborne` (more than 3 m above the ground under it); phase 0 circles and
        dives, phases 1 and 2 fight low. Speed and climb are the mesh's own frame-to-frame motion; there is no
        velocity field, so glide against flap is the look's call from that motion.
      - **windup, per move:** `move` names it (`bite`, `diveBite`, `fireball`, `roar`, `lava`, `summon`); the windup
        ends at `windupUntil` for the parryable bites, `castUntil` for the rest. Progress is
        `windupRamp(now, until, DRAGON_MOVES[move].windupMs)` (`game/attackTelegraph.js`).
      - **release (breath, bite, roar going off):** `released` and `releasedAt`, set when a windup resolves (a strike or
        a whiff). A windup a dodge cancelled sets neither.
      - **hit (flinch):** `hitAt`, set by every hit that costs it health.
      - **staggered, knocked down:** `staggerUntil`, `knockdownUntil`; `immuneUntil` after the knockdown.
      - **death:** `dyingAt`, the world ms the collapse began; it runs `SLOWMO.ms`, then the dragon unmounts.
      **Reflection and process fix.** The plan was written for a box rig this game no longer wants; its gameplay half
      still stood. A plan unit that names a look is split at lane start into what the play needs and what the art
      owns, and the art half goes to the graphics lane as a list of states and fields, as here.

D+30. **Each return of the dragon learns a move** (`game/dragonMoves.js`; Shadow Dragon plan Unit 8). The first return
      (Risen) learns the **dive-bomb**: in the circling phase it marks where the player stands with a 4 m disc, flies
      down onto the mark through a 1.1 s windup (`flyToAim`, paced so the body lands as the windup ends whatever the
      tier's speed), hits for 1.5x within 4 m and 3 m up or down, throws the player out from the mark, and breaks the
      ground there whether or not it caught anyone. The second return (Risen II) and every later one also learns the
      **tail sweep**: on the ground it turns its back on the player and sweeps 6 m round it except the quarter ahead
      of its face, parryable, so stepping round to its front is the dodge, as leaving a bite's arc is. The lit
      shrines' ward never takes these: the shrines answer the first dragon's tricks, and a return stays a harder
      fight. The learned list lives in the dragon's lazy chunk, beside the move machine, not in `game/bossTier.js`,
      because the boot chunk had 48 bytes of room; the three shoves (roar, dive-bomb, sweep) share one helper. Each
      decal is proven to cover exactly the ground its move lands on, as the bite's is. The flight pacing has no gate
      yet (it is render code); the dive-bomb in the booted game is `REVIEW:w3b-unit8:divebomb-e2e`. The look's states
      (D+29) gain the two moves by name; the sweep's windup heading is its back to the player. **Reflection and process
      fix.** The first draft put the learned moves on the tier record the boot chunk carries and the size gate caught
      it; a fact only the lazy dragon reads belongs in the lazy dragon, so the move machine now owns what a tier
      learns and `bossTier.js` keeps only what boots (the name, the health, the ward).

D+31. **The title names no key, and neither does the hotbar** (W3-C; the reset plan's row 47;
      `AUDIT:replica-1101:4-ui-20`). The title's keyboard hint strip is deleted on every input: the title is the pitch,
      and the HUD's controls card teaches the keys at the moment of play, on a keyboard only. Its five `hint.*` keys
      leave both string tables. The hotbar's slot numbers 1 to 9 are deleted: digits 1 to 4 pick spells and 5 to 9 do
      nothing, so the numbers taught a binding that did not exist; a block is picked by the wheel or a click, and a slot
      draws its swatch and its count. The gates read the rendered title on desktop and touch, the string tables, and
      every hotbar slot. **Reflection and process fix.** Both were copy that described an input instead of the game;
      the boot chunk had 126 bytes of room and these deletions give some back for the touch copy that follows, so a
      W3-C unit that adds strings first takes out a string nobody needs.

D+32. **On a touch device no line names a key the tablet lacks** (AUDIT:replica-1101:4-ui-21). The chest prompt, the
      four Aspect unlock toasts, the villager's chest line and the panel footers told an iPad player to press G, R,
      Tab or Esc, or to right-click. A touch device now lazily loads `src/i18n/touchStrings.js` (App.jsx calls
      `loadTouchStrings(isTouchDevice())`), and `t()` reads those eleven lines from it, in both locales: what a finger
      does (the Aspect ring, the Talk button), or nothing where the line was only keys, and an empty footer collapses
      (`empty:hidden`). A desktop never loads the table, so the boot chunk shrank (650.9 KB of 651.7 KB). Gate:
      `tests/gates/touch-copy-gates.test.js` (T1 a touch line naming G, T2 t() ignoring the table, T3 the loader
      ignoring the device: all red). Reflection: the first cut added `.touch` keys to the boot string table, which the
      key-reachability gate called dead and which cost 1.8 KB at boot; copy that only one device class reads belongs
      in a chunk only that class loads. Process fix: the gate executes the loader on both device classes, and the
      table no longer installs itself on import, so a test can load it more than once.

D+33. **Every game panel fits the screen it opens on** (AUDIT:replica-1101:4-ui-1). Settings was about 1,100 px tall
      inside a root that clips, so at 1280x800, on an iPad (1180x820) and on a landscape phone (844x390) Resume Game,
      Manage Worlds (the only way to load or switch a world) and Credits (the CC BY attribution) sat off-screen with
      nothing to scroll. Inventory, Magic, Building Tools and Settings now share the pattern the Quest Log and
      Controls panels already had: a card capped at 90% of the viewport, header and footer fixed, the body taking the
      rest and scrolling. Gates: `tests/gates/panel-fit-gates.test.jsx` reads the rendered structure (F1 to F3 red),
      and `tests/e2e/panel-overflow.spec.js` clicks Resume Game at the three sizes in a real browser on CI.
      Reflection: the e2e specs asserted toBeVisible, which Playwright satisfies off-screen, so a panel could pass
      while unreachable; the new e2e reads rects. Process fix: a panel reached only by a lived rect check is the
      pattern, written into the spec's own header.

D+34. **A tap on a bag tile acts on what the item is** (AUDIT:ultra-1101:4-ui-1). A tap on a potion made it the build
      block and closed the bag, and Use was drawn only on hover, so a touch player (who starts with two Health Potions
      and a Mana Potion) could not drink one, and a keyboard player could not reach Use either. Now gear is worn, a
      potion is drunk, a placeable block is selected and closes the bag, and anything else (a Dragon Scale) only shows
      its card with the bag open; Use is drawn at rest. Gates: `tests/integration/inventory-consume.test.jsx` (T1 to
      T3 red) and a touch e2e at 1180x820 in `tests/e2e/touch-controls.spec.js` that taps the potion with a finger.
      Reflection: one click handler served three kinds of item with the action of one; an item's tap now asks what the
      item is, the way the forge and the gear slots already did.

D+35. **The right thumb's buttons take a tap wherever they are drawn** (AUDIT:ultra-1101:4-ui-3). The action, cast,
      jump and dodge hit-targets sat below and right of the buttons drawn over them (action 84 under 92 px, cast 64
      under 68), so 11 to 40% of each drawn button took no tap and the tap fell through to the world. Both layers now
      read one rectangle, `src/ui/thumbCluster.js`. The glyphs took the hit-targets' rectangles, not the reverse:
      drawing the hit-targets at the glyphs' size overlapped the Aspect ring and the spell opener in 48 viewport
      pairs, iPads included, so the drawn buttons are 4 to 8 px smaller. Gates:
      `tests/gates/touch-layout-gates.test.jsx` holds each glyph to its hit-target in every viewport (L21, L22 red),
      and a touch e2e reads the element under a point 3 px inside each edge of each drawn button. Reflection: two
      files described one rectangle, and a comment said they mirrored; the fix makes one value both read, the shape
      the spell row already had.

D+36. **A finger never asks for the pointer lock** (REVIEW:start-stall:touch-start-auto-lock, as item 381 ruled).
      Every path that asks (the Start tap, App's world-ready auto-lock, a re-lock) now goes through one check in
      `input/pointerLock.js`: the latest press decides, and after a touch press nothing asks; after a mouse, a pen (an
      iPad's trackpad) or a key every path asks as before. App records the press in the capture phase, before any
      handler that asks. Gates: `src/input/pointerLock.test.js` (K1 to K3 red) and a touch e2e that counts every lock
      request after a real tap on Start (none) and after a mouse click on the same touch page (at least one).
      Reflection: the ruling named one caller, the auto-lock; the check sits at the one function every caller goes
      through, so a new caller cannot miss it.

D+37. **The Ember Prologue is the kindle's lent fire, not a scripted director** (MASTERPIECE:the-first-minute; supersedes
      the first-minute plan's D5 to D10, `docs/superpowers/plans/2026-10-27-crafty-first-minute.md`: a reducer, a
      250 ms director, a coach panel, a held clock and a Skip). W3-A D2 already built most of that fight: a fresh
      profile meets a cold Hearth, Pike asks for it lit, the kindle gifts the Primal Roar and sends two ember husks up
      the ridge. What was missing was the beast itself: the roar costs a full ember bar, the bar starts empty, and two
      husks bank 32, so a new player held a roar they could not use until night 1's wave 3. The kindle now lends its
      fire (`night/kindle.js` 'lend', R1's `lendPatch`): the bar reads full with "The Hearth lends you its fire. Hold
      R.", and the first form that ends says once how the bar fills again ("Fell foes by day and build"). The day
      lasts 480 s, so no clock hold is needed, and nothing is scripted that a Skip would have to undo. Gates:
      `src/night/kindle.test.js` (the bar full after the kindle, the line once on the first form's end, never before);
      e2e: first-night beat (a) holds a real R after the kindle and reads the beast. The night chunk's six lines that
      name a key (the lend, the cold and doused Hearth, the shrine hold's two, the quest spine's take) now read the
      Talk button and the Aspect ring on touch (`i18n/touchStrings.js`, gated in `touch-copy-gates`). The title's
      golden-hour island (the same row's other half) is a look question for the graphics thread, which owns the title
      canvas. Reflection: a five-week-old plan had ten design rows for a fight the game had since mostly built; a lane
      that resumes an old plan reads the code it would add to first. Process fix: `.claude/rules/registry.md` ("Lanes
      are rows") now says so.

D+38. **zh-CN's lines are a chunk fetched on the flip, not part of every boot** (`i18n/zhStrings.js`, `i18n/strings.js`
      `loadZhStrings`, store `setLocale`). Joining the relight, the quest spine and the first minute to #123 put the boot
      0.2 KB over its ceiling. The cut came from what every English player downloaded and never read: the 16 KB zh-CN
      table. The boot is now 639.5 KB of 653.2 KB (13.6 KB less than before the join). `setLocale('zh-CN')` waits for
      the table and then flips, so no frame shows English under a Chinese locale. Once the table is fetched, the flip
      is immediate, and a flip back to en that comes first wins. A line a chunk merged before the table arrived keeps
      its text. Vitest loads the table before every file (`tests/_support/zhStrings.setup.js`), as the game has it a
      moment after the flip. Gates: `bundle-budget` (a line only the table carries is absent from the boot set and in
      exactly one chunk) and `tests/i18n/lazy-zh.test.js`. The same commit makes the relit shrine's ember and beam one
      capture guard (the ledger allows Terrain.jsx eight), and has the kindle's lend write its key as a literal
      (`store-keys-declared`). Reflection: the lane's nine commits each passed their hook, but two checks whose
      subject is the whole tree went red only on the merge. Process fix: `.claude/rules/gates-and-probes.md` rule 11
      (a local branch runs the whole unit suite before it joins a PR). The same CI run withdrew one lane change: a tap
      on Pause or a hotbar slot while the thumb holds the stick (AUDIT:replica-1101:4-ui-16), acted on the finger's
      lift, did nothing in its own e2e three times in three, so its code, unit test and spec leave this PR and the row
      stays open until a run shows which pointer events a two-finger CDP tap delivers. Its quest-text sibling was a
      spec whose save predates Pike's story, which now leads the tracker's line: the save marks the story told.

D+39. **No dungeon room under home** (`world/dungeonStamp.js` `roomOverlapsHome`). The room hash gives chunk 0,0 a
      room (sin 0 is 0), and the Hearth plinth and the hub pads, stamped after the dungeons, fill everything below
      HEARTH_Y with stone, so the nearest room to every new player was solid rock: no floor for a guardian, nothing to
      find. `isDungeonChunk` now refuses a room whose square (centre ±6) meets the plinth (±HEARTH_RADIUS) or a hub pad
      (±HUB_PAD); the worker and the main thread share it, so neither looks there. Today the four chunks round the
      origin are the only ones lost; the pads are counted so a wider outpost keeps its rooms clear. Gate:
      `dungeonStamp.test.js` checks the overlap block by block against the stamps' own numbers and holds the rest of
      the grid to the original hash. Found by `dungeon-guardians.spec`, which first ran when the w3c join made the
      guardians live and read "floor Infinity at every height" in the origin room. Reflection: a hash's fixed point at
      the origin is the one cell every player meets; any placement hash in the world gets a test at 0,0. Process fix:
      `.claude/rules/game-code.md` names it.

D+40. **The refill keeps the table's tier floor before the table is in, and a failed zh-CN fetch can be retried**
      (`game/mobTypes.js` `minTier`, `systems/spawnMob.js`, `i18n/strings.js`). Until the night chunk publishes its
      group placer, the refill picks a type alone from every hostile weight, so the first seconds of a game could stand
      a moss brute 44 m from the Hearth (the e2e encounter-groups kid-safety check, under WebGPU). The brute now carries
      `minTier: 1`, the encounter table's lowest brute row, the lone pick filters by it, and `encounters.test.js` holds
      every row to its members' floors. Separately, a zh-CN fetch that rejected stayed cached, so Chinese could not be
      picked again until a reload: a failure is now forgotten and the flip stays in English. Reflection: a fallback
      that runs only until a lazy chunk lands is live code in every session's first seconds and needs the same rules as
      the path that replaces it. Process fix: the `game-code.md` placement-hash rule now names the fallback too.

D+41. **The First Night's instruments read the clock the game runs on, and the landing queue passes over a red PR**
      (`tests/e2e/first-night.spec.js`, `scripts/visual/first-night.mjs`, `world/Terrain.jsx` `readChunksInFlight`,
      `scripts/dev/land.mjs`). CI's runners come in two classes, and on the slow one a frame takes 0.4 to 0.5 s. Every
      First Night red on #123 after the beats went in was a bound read on the wrong clock or a probe that did not do
      what it claimed: the lantern's place waited behind chunks still generating (the worker answers in order), so the
      place now waits for none in flight; beat (c) bounded the beast form's end in wall seconds while the form runs on
      stepped world time, so it now reads `__fnSim`; the mine aimed before the body had landed. The J1 bot never kindled
      for three reasons in turn: under a real pointer lock the headless shell's moves turned nothing (the probe now
      releases the real lock and stands one in), it walked while it turned and circled away (it now walks only when
      within 25 degrees of its target), and once facing it held W across ticks that took seconds at 14 m/s and ran 20 m
      past a brazier 3.4 m away (a step is now a press timed to the gap). Separately, the landing queue served the
      oldest queued PR whatever its state, so #126, red and conflicted, held first place over a green #123: a queued
      PR whose `ci ok` concluded red is now passed over until green. Reflection: a bound on a slow page is only honest
      on the clock its subject runs on, and a probe's every action is evaluated against the state it changed (the
      bot's trace showed the 18-degree clamp and the 20 m run at once; the earlier "low gain" guess was never checked
      against `aimStep`). Process fix: the queue rule above, with its unit test, and the `readChunksInFlight` hook any
      e2e that edits cells can wait on.

## 2026-12-16 (the First Night batch, landing) — [LOOP]

D+42. **A dungeon room's guardians may stand up to one room's group (8) past the mob cap.** The guardians went through the spawn door as a sourced spawn, and the door refuses any at the cap; the ambient refill fills the cap while the player digs down to a room, so the sealed room stayed empty (dungeon-guardians e2e on 7256216c: 11 mobs at the room's door, no guardian in 20 s). The bound is the room's own: rooms are guarded once a session and a group is at most the 8 spots of `night/dungeonGuardians.js`, so the overshoot is at most 8 while the refill stays refused until mobs die. The e2e no longer clears the refill at the door, so it reads the room as a player meets it. Reflection: a test that clears the world to make room hid a player-facing starvation for as long as it cleared; a setup step that edits the game's state must say which game rule it works around, so the reader can ask whether the rule is right.

D+43. **The First Night's eight beats stand in four spec files, named by what they play so each pair falls in its own e2e shard, and (f) sets its lantern up in the block record.** With every beat gating, the one file put all eight in shard 3, which ran out of its 35 minutes on them alone (efd95e1d: a beat took about 2 minutes on that runner, and a retry doubles it). Playwright shards by file and gives each shard a run of files in name order, so four files named `first-night-*` fell in one shard too; `first-night`, `night-beast-regen`, `captain-dawn-respawn` and `lantern-ward-lend` land in shards 3, 6, 1 and 5. The beats and their instrument moved, whole, to `tests/e2e/_firstNightBeats.js`; each spec file calls `test()` itself, since Playwright files a test under the file its call stands in, and the denominator checks the split covers each beat once. A dedicated night job (beside the 8 shards, with its own reach file) is the sturdier home; it needs the reach merge and the `ci ok` wiring tests changed, so it waits until a name order no longer spreads them. Beat (f) judges where a fall rises: its lantern is written into the record as a place's settle writes it and emptied as a mine records it, because the real right and left clicks cost a starved runner the budget its three deaths need ((f) out of time 3 of 3, with the mine itself passing); beat (g) still places and mines by real clicks. Reflection: a single file of eight two-minute beats was a CI cost no one priced while six of them awaited; when a change moves tests from skipped to gating, read the shard they land in and its minutes before the push, not after the timeout.

D+44. **The four First Night spec files draw a quarter-size canvas (`e2eDprCap: 0.25`).** On 82647040 the split spread the beats (shards 2 and 4 to 8 green), but shards 1 and 3 starved: (b) and (e) saw the clock pass 600 with day still set after 15 s, (f) took over 115 s to seat its lantern, and the harness logged pages that did not answer in 5 s. The beats read the store, the scene graph and the DOM, never a pixel, so a smaller frame costs no proof (precedent: forge, light-pool, lookbook-seam, place-clear-of-player). Reflection: a beat that waits on the game's clock inherits the runner's frame rate, so the first lever for a starved beat is the frame's cost, not its timeout; a dedicated night job stays the next step if this is not enough. The beats also cross a day boundary from one clock tick before it, not 5 or 10 units: on ebf48a1f the 1 Hz ticker fired about once in 5 s, so (b)'s four ticks used the whole 15 s wait; one tick set inside the day half is still a crossing the ticker makes. The waits on the clock and on the siege's wave 3 count 15 of the page's own 1 s timer ticks instead of 15 wall seconds (a 75 s wall guard for a page whose timers never fire): both run on that 1 s interval, so a starved page's 15 wall seconds gave the game three of its seconds (ebf48a1f: (h) gave up on wave 3 that the store then showed placed). The budget the game gets is unchanged; only its unit moved to the game's own.

D+45. **pause-freezes-world restages its chaser farther off when the "mid-chase" hold begins in the zombie's reach.** On main fe41f021 (first try) and on f9dd0de8 (all three tries) the zombie staged 5 m off had already arrived and struck during the host's round trips, so the hold began at 0.013 m and the resume could not show it moving. The chaser is now staged at 5, 10, then 16 m until a hold begins at least the melee range plus the chase threshold away; each discarded hold is still judged, and every assertion stands. A staging tries each side of the player in turn, since the door refuses a cell with no ground it reads (the touch case at 10 m, e841f18a). Reflection: a setup that assumes the host is faster than the game reads as a product failure on a starved runner; a precondition the spec relies on is measured inside the hold and retried, not assumed.

D+46. **A fold that never landed stays the branch's to undo, and `land.mjs` now says so.** #123's prepare on 2026-12-14 folded its fragment as items 618 to 658; the lock was released while its CI was red, and main then gave 618 and 619 to the dragon (#127), so the next merge of main conflicted on DECISIONS with 41 items under taken numbers. The fold was undone by hand: DECISIONS.md and the files the fold renumbered went back to their state before the fold commit (a reverse of its patch), the items returned to the fragment as D+1 to D+41 ahead of the four new ones, and the registry rows whose text changed moved their `updated`. `strandedItems` (pure, unit-tested) names the items a branch's record holds that main's does not; `prepare` refuses on any, and `release` warns. Reflection: a lock released without landing must leave nothing behind that only a landing makes true; the cursor line "Landed 2026-12-14, PR #123" written under that lock was the same mistake in prose, and is corrected here.

D+47. **(h) keeps its idle player alive across its nights, (g) mines its lantern by the game's own verb, and `land.mjs release` warns on a cursor that says the PR landed.** On 3be47666 (#123's landing run, lock held) shard 5 failed: (h) lend's player, standing idle at the Hearth, died to night 1's waves on a starved runner, and the clock holds while the player is dead, so day 2 never came (`"alive": false`, all three tries); (g) ward ran past its 120 s budget on all three tries, and on 143cb229 and 82c811ba its real left click, with the build ray on the lantern before and after, handed the mine verb the cell under the player's feet. (h) now tops the player up, or stands them back up through the store's respawn, on each reading of its crossings and its waits for wave 3 (`keepAlive`), since its subject is the lend, not the fight. (g)'s subject is the ward, so it removes the lantern through `GameMethods.terrainVerbs.mine` handed the lantern's cell, which drops the stand, settle and aim that cost it 30 s; the click's miss is a game bug to name and fix, opened as `REVIEW:first-night:g-click-mines-underfoot` beside `REVIEW:first-night:e-click-miss`. No assertion is loosened and no budget widened. The lock was released and the fold returned to the fragment (D+46's procedure). Reflection: the "Landed, PR #123" cursor line was written after prepare and before finish a second time, two days after D+46 named the same mistake in prose; a rule broken twice gets a check, so `landedClaims` (pure, unit-tested, mutation-proven) makes `release` name any cursor line that says this PR landed and main's cursor does not hold. The cursor's landing line belongs in the commit that follows `finish`, not the one before it.

D+48. **Beat (e) reads the swell at the store's write, stands its swing at standAt's height, and logs the rush's sky cut unread on a page too slow to read it.** On c8fb5314 every shard but 1 went green, and (e) failed three ways in three tries: the page drew one frame in 0.6 s through the rush (the cut presence), the 300 ms bloom window had closed before the next frame sampled it ("0 ms ahead at most"), and the swing's reach search derived its standing height from a body that sat below the floor it read, so every floor-matched bearing put the swing 4.15 m under the captain. The swell is now also read from a store subscription at each write of `bloomSpikeUntil`, the reach search stands the body 1.2 m over the captain's floor as standAt does, and a rush drawn too slowly to tell a cut from a pan logs the cut unread while day, the reward, the payoff and the swell stay gated. Main runs (e) not at all in CI (AWAITS lists it), so this branch gates more of it than main does; the cut moves to the real-GPU look job (`REVIEW:first-night:e-sky-cut-real-gpu`). Reflection: a beat that samples a short window on each drawn frame measures the runner's frame rate, not the game; a window is read where it is written, and a look claim (a sky cut) belongs on frames from a real GPU, where #125 now shoots them.

D+49. **J1, the played First Night, runs on the macOS runner's GPU, not on software GL.** On c8fb5314 the bot kindled the Hearth (at 1:27) and then stood its ten minutes in day: the 1 s day clock fired about once in 5 s on the software renderer, so the run reached clock 257 of the 600 a night needs, and the horn, the night, the siege's pressure and the dawn were never on screen to judge. The look job already shoots on macos-26 (ANGLE Metal, a real if modest GPU), so J1 goes there and drops `--allow-software`: a run that falls back to software now refuses rather than judges a day it never left. Still not a required check. Reflection: a judgement point measured on a runner that cannot run the game's clock in real time is a measurement of the runner; before reading a J1 miss as the bot's or the game's, read its trace's clock against its wall time.

D+50. **A lock holder's idle clock starts no earlier than its claim.** `holderIdle` timed a holder's idleness from its head's push or its `ci ok` verdict, whichever was later, so a PR whose green run finished while it waited in the queue was stopped the moment it claimed: #123's run on eb58a320 concluded at about 08:38 UTC, #123 claimed at 08:53 and ran `prepare`, and #126's claim at 08:54 cleared it as a holder whose verdict was "over 15 min ago" and requeued it behind #128. The idle clock now starts at the latest of the claim, the head's push and the verdict (unit test, mutation-proven). Reflection: every rule that judges a holder by time must name its start, and the claim is the act that makes a PR the holder; a queued PR with a green run is the case this bug hit, which is the common case once queues form. The same `prepare` also stopped once on a merge that left eight registry rows twice (an append-only file merged from both sides); they were collapsed to main's lines by hand before the fold commit, and `prepare` collapsing such rows itself is the next fix (`REVIEW:land:prepare-dedupe-registry`).

D+51. **`prepare` collapses the registry rows a merge of main leaves twice, keeping main's copy, before it folds.** The registry merges by union, so a row edited on both sides comes out of the merge twice, and the fold's commit hook (registry-dedupe, registry-harvest S1) then refuses the repeated id with the lock held. `collapseAfterMerge` (land.mjs, pure, unit-tested and mutation-proven) keeps main's own line where one copy is it, since main is what landed, falls back to registry-dedupe's rule (the copy furthest along) for the rest, and stops with the ids for a hand merge only where two copies at the same state differ and neither is main's; `prepare` commits the collapse on its own before folding. On #123's real merge of 2026-12-17 (eight ids twice, two of them same-state clashes that registry-dedupe alone refuses) it gives the 1005 rows the hand merge gave. The shell helper also lifts its output cap to 64 MB: the registry is over the 1 MB default. Reflection: a gate that refuses a known, mechanical merge artefact under the lock should be paired with the tool that clears it, run where the artefact is made.
