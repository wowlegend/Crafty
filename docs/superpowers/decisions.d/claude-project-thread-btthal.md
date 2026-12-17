## 2026-12-17 (W3-A J1) — [LOOP] the siege goes for the fire; the played night's bot keeps to its own ground

D+1. **A siege marcher senses the player only within 6 m** (`game/mobArchetypes.js` MARCHER_SENSE_M, `senseFor`; the AI
     worker reads it for a mob that carries a siege role and a march anchor). Why: with a hostile's full 20 m sense,
     every marcher turned on a player anywhere near the home, so none reached the brazier and the flame never moved
     (J1 on c0572911 and on ed943a87: the flame's low 1.00 both nights). The siege's promise is that the Hearth is
     what is under attack; now a marcher walks past a player who keeps their distance and fights one who meets it,
     and an unguarded brazier dims. The leash is the type's own, so a marcher that loses the player goes back to the
     fire. Pack alert still rouses a marcher, which the 9 m leash then sends back.

D+2. **The J1 bot fights only on its own level and steps back from a foe under its feet** (`scripts/visual/first-night.mjs`
     CLIMB_M 3, POINT_BLANK_M 1), and its trace names the foe it aimed at. Why: the log showed the bot walking off the
     home's edge after a skeleton 8 m below and dying to its arrows twice by day, and standing on a foe's spot swinging
     at the ground, which mined a pit (y 55 to 51). Neither is how a steady player plays, so the pressure numbers read
     the bot, not the night. The cloud session cannot open the run's artifact, so the log is the only view.
     Reflection: three J1 rounds tuned the bot by guess before the log said what it was fighting; the process fix is
     the trace's target field, which makes every later J1 log answer "what was it doing" without the video.

D+3. **A chaser stops at arm's length, 1.2 m from the player across the ground** (`game/mobMovement.js` MOB_STANDOFF_M,
     `holdsStandoff`; the AI worker stands an aggroed foot chaser inside it, never a skeleton, a mob seeking cover or a
     shoulder charge). Why: chasers walked to the player's own point and stopped 0.15 m short, so a pack stood inside
     the player (J1 on 1fda9800: duskhounds within 0.1 m of the body all night). The mob's mesh filled the camera and a
     swing at it pointed at the ground and mined a pit. The standoff sits inside every type's melee reach (1.8 m the
     shortest, a unit gate checks every type), so a mob at it still lands its blow. The bot's point-blank step-back
     drops to 0.6 m: at 1 m, with mobs inside the player, it stepped back all night, never swung, and died 68 times.
     Reflection: D+2's step-back read one run's symptom as the bot's fault; the trace showed the game's, so the fix
     went to the mob, where a player meets it too.
D+4. **Night 1 sends 3, 3 and 4 marchers (was 2, 2 and 3), and J1 reads the horn from the game's clock.** J1 on
     a66ce1fe played the first night with no deaths and the lowest health at 61 % (in band), but the player was
     engaged only 30 s and the Hearth flame never dipped: seven marchers met one player and fell before any stood 15 s
     at the brazier, which is what a visible quarter of flame costs. Ten marchers keep the night survivable (the
     captain is still the only elite) and leave some free to walk past the fight. The horn read 3:55 against 4:00
     because the bot counted seconds from its own first frame, after the game clock had already run; t0 now steps
     back by the clock it finds. A wave larger than one tick's placement (3) is announced per batch; voices already
     hear it as one wave, and the test now says so and checks each marcher is announced once.
     Reflection: a band missed by a measuring offset looks like a game fault; read the bot's zero before tuning the
     game against it.
D+5. **A burning Hearth keeps its 32 m calm by day; the horn is timed on the game clock.** J1 on 7210811e died nine
     times, five of them before the horn: once kindled, the Hearth kept natural hostiles out to only its 16 m ward, so a
     skeleton placed 28 m off the brazier shot the player at home all day, and lighting the fire had made home less safe
     than the cold Hearth's 32 m calm (D2). The calm now holds while the Hearth is cold, and by day while it burns
     (`homeCalm`, systems/spawnMob.js); at night only the ward is left, so the siege and the night's own mobs still come,
     and a doused Hearth keeps nothing. The horn read 4:10 because the game clock stands still while the player is dead
     and the beat counted real seconds; a timed beat is now read on the clock the log carries, the one measure of play
     time. Night 1 keeps 3, 3 and 4 for one more run, since the day's skeleton was still shooting at the Hearth through
     the night and its deaths are not yet the siege's.
     Reflection: a night miss with day deaths in the trace is the day's fault first; read the deaths' times before
     tuning the night.
D+6. **A siege marcher fights only a player in its way, until it is struck.** J1 on 561c11e8 passed every beat and the
     pressure band (no deaths, health low 57 %, 100 s engaged, the horn at 4:00 of play) and missed only the flame:
     the bot stood 9 m out on the march line, and at D+1's 6 m sense every marcher turned on it, so none reached the
     brazier. An unhurt marcher now senses the player only at arm's length (2.5 m) and walks past; one the player
     strikes turns on them with its full sense (`marching`, game/mobArchetypes.js). Defending the Hearth becomes going
     after each marcher while the others walk on, which is the siege the flame was made for. The pack alert needed no
     change: it can set an unhurt marcher aggro, and its arm's-length leash lets go the same tick (a worker gate holds it).
     Reflection: D+1 tuned a distance where the rule wanted a state; the question was never how near, but whether the
     player had made the fight.
D+7. **Two First Night e2e specs wait on the page's state, not the wall clock, so the WebGPU run can pass them.** Under
     WebGPU on CI (the WebGPU renderer's WebGL 2 backend, no GPU) a frame took 1440 ms against 453 ms under WebGL on the
     same runners, and two specs that came with #123 timed their waits in wall seconds. shrine-hold pressed G after a
     fixed 1.5 s, before the camera G reads had reached the shrine ("G started no hold", 3 of 3), and read the wave after
     a fixed 3 s; it now waits for the camera at the held body and for the door's first shrine spawn. captain-dawn-
     respawn (f) spent 44 s a death against 8 s under WebGL and ran out of its 120 s with two deaths to go; a death now
     waits for the body's reading to follow it (two to ten frames), not stand()'s fixed ten. No budget was widened.
     Reflection: a spec written against one renderer's frame rate times its waits in frames or state, never in wall
     seconds; the slow path is also a user's (a browser without WebGPU falls back to it), so the 3x is passed to the
     engine's owner.
D+8. **Every siege wave comes from two sides at once.** J1 on 59c3f89e, with each marcher traced, passed every beat and
     the health band (no deaths, low 38 %) and missed engaged time (31.5 s against 60) and the flame (never below full):
     from one bearing a wave arrived together, the bot met it 10 to 17 m out and killed all three in about 10 s, before
     any reached the brazier. The night now always has two bearings (pairwise 90 degrees or more, as night 3's pair
     already was) and each wave's members alternate between them, the side that sends more turning over wave by wave
     and the captain coming from the richer bearing (`planNight`'s flank, siegeRun places each member in its own
     sector). Defending is now a choice of which flank to meet while the other walks on to the fire. Nights 3 and on,
     which sent whole waves from alternate sides, split every wave too. Beat (b) reads wave 1 from either sector and
     stands square to the first bearing on the side away from the second, so the second flank's march does not cross it.
     Reflection: a defender who can meet every threat in turn never feels the fire at risk; pressure the brief asks to
     be felt needs two things at once, which no wave size alone gives.
D+9. **The played night's bot goes back to the fire when nothing on its level is left to fight.** J1 on 0d5de644, the
     first night with two flanks, met the pressure band (no deaths, health low 53 %, 120 s engaged) and put the flame
     out: the bot chased wave 2 down the slope west of the Hearth to y 47 and stood there idle, while wave 3's marchers
     sat at the brazier 6 m above it, across CLIMB_M and so never its foes. A player sees the brazier dim; the bot now
     walks back to within 4 m of it at night whenever it has no foe on its level. The game is unchanged; J1 re-reads.
     Reflection: a scripted player that stands still when it sees nothing is blind in a way a person is not; give it the
     cue a person acts on (the fire behind it), not a wider view.
D+10. **The Hearth's pad steps down to the land one block at a time.** J1 on afff99c4 dipped the flame and held it
     (low 0.75) but read marchers standing 10 m from the brazier for minutes, and the bot, sent home, stood at (2, 8)
     for 150 s: the pad is capped at y 51 over a grade that falls to 45, and on its low sides it ends in a ledge of two
     blocks or more, which a mob never steps up (game/localPath.js STEP_UP, 1.25) and a walker does not climb. The stamp
     now raises the ground around the footprint, never cutting it, to one block under the pad per block out, for six
     blocks (`HEARTH_APRON`, the deepest fall the footprint's grade has), each raised column keeping its own surface.
     The change moved the stuck-in-rock gate's first wall case, which then lifted a body clipped into a 6 m wall onto its
     top at 120 Hz: the load fit (game/formFit.js) read its grid's outermost ring, 12 steps of 0.05 m, as past
     LOAD_REACH by one float ulp, though offsets() had admitted it, and so refused the only clear spot beside the wall.
     The reach check now takes the same 1e-9 tolerance. The switch-off digest of chunk (0, 0), which holds the pad and
     its apron, is retaken (smooth-ground-worker-gates); the other three chunks match as before.
     Reflection: a siege that stalls is first a question of whether its walkers can walk the ground; read the stalled
     positions against the terrain before tuning numbers. And a sampled gate is only as wide as its samples: a world
     change that moves the sample can surface an old bug, which is the gate earning its keep, not noise.
D+11. **E1 plays on the macOS runner's GPU, as J1 does.** E1's first completed run (afff99c4) ran on ubuntu with
     `--allow-software`: in 560 s of play the day clock reached 172 of 600, a dusk hound killed the bot four times at the
     Hearth between its slow ticks, and the horn, the dawn and every economy field were never reached. J1 left software
     GL for this same reason (c8fb5314); E1 now runs where J1 runs, without the flag.
     Reflection: when one job moves off a broken environment, every job that shares the bot moves with it; the J1 move
     named its reason and still left E1 behind.
D+12. **A siege wave arrives in pairs 12 s apart, its captain last.** J1 on 4f07da78 passed every beat and two of the
     three pressure checks (health low 45 %, the flame dipped to 0.75 and held, no death) and missed the third: 45 s
     engaged of the brief's 60. Each wave was placed in one second, met near the fire and killed in about 15 s, and the
     bot then stood at the fire for a minute until the next; wave 3's captain came at its head and was killed 10 s after
     the launch, which ends the night. `planNight` now gives each member `delayUnits`, the pairs `MEMBER_GAP_UNITS` (30)
     apart and the captain one gap after the last pair (night 1: 0, 0 and 12 s; wave 3 0, 0, 12 and the captain at
     24 s); the director places a member only once it is due. A pair still lets one marcher reach the brazier while the
     player fights the other, so the flame's dip is kept; every wave, at the cap of 10, is in before the next wave and
     before dawn (siegeDirector.test.js 'the arrival'). The e2e toWaveThree now waits for the captain's own arrival.
     Reflection: a pressure number counts time, and time is set by the gaps between fights as much as by the fights; read
     where the trace says "idle" before adding foes. And the climax belongs at the end of the last wave, not its start.
D+13. **DECISIONS 2026-11-01 (W3-A PR A) item 435 gave the wrong cause for its per-mob draw swing.** It said the
     per-mob figure swings between runs "with the frames that carry a shadow render". PR A's round 2 dynamic review
     read the logs: every Chromium reading on a build without the ghost-model fix was 13.5 draws a mob, and every
     reading after it 22 to 26; the swing came from ghost models (a model left drawn after its entity, so the staged
     mobs' count was diluted), not from shadow frames. Round 1's "per-mob draws did not change" was measured with those
     ghosts in the scene and says nothing about the fixed build. Item 435's elite difference stands (the reviewer
     reproduced +6, +6 and +5). The per-mob figure on the fixed build is unmeasured here: the cost probe needs a real
     GPU, and none of today's runs staged mobs for it.
     Reflection: a dated record keeps its error and gains a correction that names it; a cause written beside a number
     needs the reading that shows it, or the word "guess".
D+14. **J1 plays two takes, and its bot engages only what it will close on.** J1 on 0019c45f (the pairs) missed all three
     pressure checks: 7 deaths, health 0, the flame out at dawn. Its trace says why, and it is not the pairs: seven
     hostiles stood near the hub from the first second (the take on 4f07da78 had two), and for 200 s of the night the
     bot faced one skeleton 8 m off and 23 m from the Hearth, past `DEFEND_M`, where it would not stride; the archer kept
     its range and shot it five times dead. A player who will not chase an archer walks home, and the archer that follows
     to its 12 m range is inside the ground they hold. So the bot's foes are now only those inside `DEFEND_M`, and with
     none it walks back to the lit fire by day as by night. The workflow plays J1 twice side by side (matrix `take`),
     because the world's first mobs are drawn at random and one take cannot tell a tuning from a roll; the pairs' effect
     on engaged time is read from both takes.
     Reflection: before tuning on a played verdict, read what the bot was doing when it lost; a measurement whose noise
     is larger than the change it judges needs more takes, not more tuning (the two-take matrix is the process fix).
D+15. **First Blood is retired: the first kill is the story's gate beat, paid once.** Old Pike's gate beat
     (night/questSpine.js) asks for the first horror cut down at the gate, in the words First Blood's lore already used,
     and pays 40 XP and 10 coins on its hand-in; First Blood (one kill, 30 XP) completed on the same kill and paid it
     again. It joins the builder quests in `RETIRED_QUESTS` (game/saveSchema.js): a save's active entry is held out of
     the feed and written back, and one completed and unclaimed is paid on load once. A fresh world now opens on Hunter,
     Miner and Spellcaster. The other bounties stay as counters beside the spine: each asks for more than the beat it
     shares an act with (five kills, three nights). tests/gates/first-kill-pays-once-gates.test.jsx: a fresh world's
     first kill completes no bounty, and no bounty asks for a single kill.
     Reflection: two systems that reward the same act are one feature written twice; when a story beat is built over a
     counter, retire the counter in the same change.
D+16. **The encounter table names only the contexts something draws; the siege and the shrine keep their own waves.**
     The encounters plan (2026-10-27) wanted one table to feed four consumers. As built, ambient groups
     (night/groupPlacement.js) and the dungeon guard (night/dungeonGuardians.js) draw from night/encounters.js, while the
     siege director picks each wave member itself and a shrine hold reads its own per-tier waves; the table's five siege
     rows and two shrine rows were drawn by nothing, so tuning them changed nothing. The siege's pacing (3, 3 and 4
     marchers, pairs 12 s apart, ember elites split across waves 2 and 3, a captain last) is a design of its own that a
     weighted group row cannot express, so the dead rows are deleted rather than wired in: this supersedes the plan's
     one-table acceptance. src/night/encounters.test.js holds the table to the contexts it is drawn in. The row
     MASTERPIECE:encounters-and-a-siege-that closes as superseded: the siege marches from a stated bearing on the lit
     Hearth (beats a, b, e on CI; J1 plays it), and whether it reads as a siege is REVIEW:w3a-first-night:j1-verdict.
     Reflection: a data table with a context nobody reads is a silent knob; a test that pins the table's contexts to its
     drawers keeps the next one from appearing.
D+17. **A rise at a lantern or a shrine routs the siege about it for 8 s.** N8 raised a fallen player at the lit light
     nearest the fall, among the marchers that had just killed them, with only the 5 s respawn shield between. Now the
     respawn sends `EVENTS.risen` (kind, x, z) and the siege director routs every live marcher within the lantern's
     16 m ward: for 8 s of world time it runs toward a point 24 m out along the light's bearing to it
     (night/siegeDirector.js `ROUT`, `routPoint`), and the worker's `senseFor` gives a routed mob no sense and no leash,
     so it turns on nobody, pack alert included. When the rout ends the marcher marches afresh. A rise at the origin
     spawn, beside the Hearth, routs nothing: the Hearth is the siege's objective, and a death there costing the flame
     its marchers' pressure would make dying a defence.
     Reflection: a rule written as a brief's line ("siege mobs flee for 8 s") hid a missing state in another thread (the
     worker had no flee); name the seam a feature crosses before calling it one unit.
D+18. **Night 1 sends 4, 4 and 4; every later wave one more than before.** J1 on 2544f7dc, the first two-take run with
     the bot holding only the ground inside 20 m: no deaths, health low 42 and 41 % (in band), 47 and 50 s engaged, and
     the flame never dipped in either take. Each wave was met and killed in about 20 s before any marcher stood at the
     brazier. Four a wave is two pairs, so a second pair is coming while the first is fought; wave 3 stays at four
     (three and the captain) because the no-kill cap check fits 12 members on night 1 at tier 0, not 13. `BASE` rises
     from 2, 2, 3 to 3, 3, 4 so night 2 (4, 4, 6) still ramps past night 1; the cap check holds on all 60 night-tier
     cases.
     Reflection: the two-take matrix earned its place at once: two takes agreeing on 47 and 50 s is a reading a single
     take could not give, and it says the miss is the siege's size, not the bot's luck.
D+19. **The first hour's economy, measured: the Forge prices and pickup XP stay.** E1 on 2544f7dc (the macOS runner's
     GPU; the J1 bot played past dawn to level 5): level 2 at 262 s, level 5 at 792 s (13.2 minutes of play), 40 coins
     at the first dawn and still 40 at level 5, the ember bar at 32 on the horn and full on wave 3, and the first Forge
     offer it could pay for the chest, in its first seconds. Forty coins buys the two buys night 1 asks for, a stone
     blade (4 stone and 10) and a lantern (2 coal, 1 iron and 20), and night 2's dawn pays 20 more toward iron (30); a
     diamond blade (80) or a tier-3 relic (100) is a third-night goal. Level 5 inside a quarter hour leaves the hour's
     other three quarters for the shrines and the dragon's return. So the prices (DECISIONS 2026-10-29 item 61) and the
     pickup XP after the meat rows went (item 71) are kept. Coins stand still after dawn because the bot hands in no
     bounty by day; dawns and bounties are the income by design. The 12 coins fewer than 0019c45f's 52 are First
     Blood's (D+15). A grab relic's strength is unmeasured by a bot that casts none: REVIEW:e1:relic-power-unmeasured.
     Reflection: a measurement row that waited six weeks closed in one run once the instrument (E1) existed; open the
     instrument's row before the tuning rows that wait on it.

D+20. **The Hearth's calm turns the day's hostiles away, not only their spawns.** J1 on f70e981d (night 1 at 4, 4 and 4):
     take 1 met every mark (0 deaths, health low 58 %, 64 s engaged, the flame down to 0.75 and held at dawn); take 2
     died six times, every one before the horn, idle at home while one skeleton shot from a ledge about 15 m off the
     brazier. spawnMob kept it from standing up inside the 32 m calm (D+5) but not from walking in on its aggro. Now
     every hostile a natural spawn placed carries `natural`, and once a second while homeCalm holds one inside the calm
     turns on nobody and walks out along its bearing to 40 m, let go past 36 m or at dusk (night/hearthCalm.js). The
     siege, the kindle, a shrine's waves and a room's guardians are never natural, so the night is untouched; home by
     day is safe in fact, as D+5 meant it to be. Night 1 keeps 4, 4 and 4: take 1 shows it in band.
     Reflection: D+5 fixed where a hostile is born and called home safe; a promise about a place is kept on whoever is
     in it, so test the place's state, not the door into it.

D+21. **Night 2 and after keep their sizes; only night 1 rose (reverses D+18's BASE).** At BASE 3, 3 and 4, night 2
     sent 4, 4 and 6; lantern-ward-lend (h) on f70e981d jumped to its third wave three times and found waves 1 and 2
     standing (eight) and wave 3 never placed: with the day's 16 the cap of 24 was full, and the horn's clearance
     retires only mobs past 30 m of the player and not fighting. The unit check that every night fits its cap modelled
     a day population the horn could clear. BASE goes back to 2, 2 and 3 (night 2 at 3, 3 and 5, as (h) has passed it);
     night 1 stays 4, 4 and 4, which J1 take 1 put in band, and night 2's bigger third wave and x2.4 captain still raise
     it.
     Reflection: a size raised for one night's measurement was pushed onto every night with no measurement of them;
     change only what was measured, and let the e2e that already covers the next night speak before widening it.

D+22. **Night 1's pairs come 16 s apart, and the flame loses a quarter in 11 marcher-seconds.** J1 on 39e380b5 (the
     day calm in, night 1 at 4, 4 and 4): both takes 0 deaths, health low 45 and 36 % (in band), but 53 and 54 s
     engaged and the flame never off its first quarter; f70e981d's clean take had 64 s and 0.75. Engaged is time with a
     hostile within 8 m, so a second pair met while the first still stood adds nothing: night 1's pairs now come 40
     units (16 s) apart (`NIGHT_ONE_GAP_UNITS`), later nights keep 30. A marcher that reaches the brazier is cut down in
     a few seconds by a defender who stands by it, so FLAME_DRAIN rises from 1/60 to 1/45: two left on it douse it in
     22.5 s, and the first quarter goes after about 11 marcher-seconds rather than 15. Both are night 1's pacing and the
     drain; the waves' sizes are unchanged.
     Reflection: four takes of one size ran 53, 54, 64 and 105 s engaged; a band this near its edge needs two takes
     in band on one head before a row closes, which J1's two takes now give.

D+23. **Night 1's marchers stand at 1.25 times a husk's health.** J1 on dc53c830 (16 s pairs, the faster drain): no
     deaths, health low 46 and 49 %, the flame dipped to 0.75 and held in one take and not the other, but 47 and 51 s
     engaged: the wider gap did not add time near the player, since a defender by the fire cuts each marcher down in
     about 4 s wherever it arrives. Time near a marcher is its health over the defender's damage, so night 1's wave
     marchers now carry 1.25 of it (`NIGHT_ONE_MARCHER_SCALE`, applied as the captain's scale is); its captain stays at
     1.6 and later nights at 1, since they bring more marchers and ember elites. Health had room: the lowest stayed
     above 45 % in every take since the day calm.
     Reflection: the gap was a guess at overlap without reading what engaged counts against; read the metric's
     definition (a hostile within 8 m) and the per-marcher time before choosing the knob.

D+24. **Night 1's marcher health goes by wave: 1, 1.4 and 1.4 (amends D+23).** J1 on c264a90f (1.25 in every wave):
     take 2 met every mark (0 deaths, health low 49 %, 61 s engaged, the flame 0.75 and held); take 1 met two of three
     (60 s, the flame 0.75) but its health fell to 26 %, and all of that fall was wave 1 against a level-1 bar of 100;
     after it the bot had levelled and never lost a fifth of 170 to 190. So wave 1 stays at a husk's own health, where
     the night before stood above 45 % at level 1, and the levelled waves 2 and 3 carry 1.4, which keeps the night's
     added marcher health about where 1.25 everywhere put it. The night now builds, as a siege should.
     Reflection: a band missed at one end while the other is met is a shape question, not a size one: find the beat
     the miss happened in before scaling the whole night again.
