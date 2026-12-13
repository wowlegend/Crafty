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

D+37. **A tap works Pause, a hotbar slot and the Settings gear while the other thumb holds the stick**
      (AUDIT:replica-1101:4-ui-16). They acted on the click, and a tap's click never comes while another finger is
      down (Chromium cancels the tap; iOS's recognizer fails). They now act on a touch's lift through
      `src/ui/liftOrClick.js`, which swallows that lift's own ghost click in the capture phase (the reason Pause chose
      the click: the resume overlay mounted under the finger took it as a resume), while a mouse or a key still acts
      on the click. Gates: `src/ui/liftOrClick.test.js` (G1 to G3 red) and a two-finger e2e that holds a raw touch on
      the joystick through CDP while a second finger taps a slot and Pause. Reflection: the ghost-click guard had been
      bought by giving up the lift; a guard that swallows the one click keeps both.

D+38. **The Ember Prologue is the kindle's lent fire, not a scripted director** (MASTERPIECE:the-first-minute; supersedes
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
