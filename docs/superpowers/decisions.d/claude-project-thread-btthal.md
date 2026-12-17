## 2026-12-17 (W3-A J1) — [LOOP] dawn lets the night's marchers go; the respawn beat split to fit its budget

D+1. **Dawn releases the night's marchers to the day** (`night/siegeRun.js` release: march anchor, siege role and wave
     taken off, the mob made natural, its rout ended). Why: beat (h) went red on 72cea830 because night 1's twelve,
     never untagged at dawn, still counted as the siege on night 2: the horn's clearance spares a siege mob, so they
     held night 2's cap of 20 with its first eight and its captain was never placed. A released marcher is a day mob
     like any other, which the next horn may retire. Reflection: the release was tested on a load but never as night 2
     placing in full with night 1 alive; the process fix is that test (siegeRun.test.js, night 2 placed whole with
     night 1's survivors walked off), mutation-proven by keeping the siege role, and the gates for a lantern mined
     before its placement's answer and for marchers routed from a player risen among them.

D+2. **Beat (f)'s third death is beat (i), on its own page** (`tests/e2e/respawn-mined.spec.js`). Why: three deaths on
     one starved software-GPU page did not fit the 120 s budget: (f) ran out 3 of 3 on #133's merged head and once on
     main 59fdec7b, 13 to 53 s spent coming into play and up to 52 s a death, the third never reached. The three checks
     are unchanged; nothing was skipped and no timeout widened. Reflection: the beat's budget was set by its first
     two deaths and never re-read as the world grew heavier; the process fix is the per-step laps every beat now logs,
     which named the cost here at once.

D+3. **Night 1's pairs come 20 s apart, not 16** (`night/siegeDirector.js` NIGHT_ONE_GAP_UNITS 50). Why: J1 held a
     hostile within 8 m for 47 to 61 s over ten takes against the brief's 60, its trace showing a wave fought in 10 to
     20 s and idle about 50 s after. Engaged time is the union of the pairs' fights, so a wider gap adds to it without
     a second foe at once; more health in wave 1 (a take at 26 % low there) or a larger wave (the cap fits 12) cannot.
     Reflection: four rounds moved this number by a few seconds against a spread of about 14 s from two takes a head;
     the next round reads the trace's per-wave fight time, not the total, before it moves a knob.

D+4. **Beat (e) waits for the captain's kill on the page's own seconds, and (g)'s click miss is not the game's**
     (`tests/e2e/_firstNightBeats.js`). Why: of (e)'s first-try fails on CI since its miss line carried the after-state,
     two were the click (c0572911, 90c81098), and both read the captain gone, the player alive and the string's one
     swing 21 to 27 s before that read: a page stalled past a 5 s wall wait while the kill had landed in the click's own
     handler. The wait now counts the page's seconds (withinPageTicks, 15 at most) and the line carries the mousedown's
     time and the read's. (g)'s real click mined the cell at the feet because, under a held lock, CI's synthetic mouse
     turns the view 640 x 400 px before a mousedown (measured by talents.spec.js); 400 px takes its 2 m aim from about
     -29 deg to -75 deg. Row REVIEW:first-night:g-click-mines-underfoot is closed as superseded by (g)'s verb mine.
     Reflection: both rows were opened from a failure line that named the aim but not the clock it was read on; the
     process fix is that a miss line after a real input carries the input's own time beside the read's, so a stall
     reads as one.

D+5. **The lantern's real clicks are beat (j), on their own page** (`tests/e2e/lantern-by-hand.spec.js`). Why: (g) ran the
     wheel, the stand, the world settle, a right click and a left click before its 200 ambient attempts, and on a starved
     runner it ran past its 120 s (a lantern placed 64 s in on 08b130bf, about 5 of 25 runs at 2.2 min). The ward needs
     none of the clicks, so (g) seats and empties the lantern in the record and (j) places it by a real right click and
     mines it by a real left click, each aimed on its own mousedown (armAimAtCell), the mine waited on the page's seconds.
     The game's mine verb stand-in (mineLantern) is deleted: (j) proves the click itself. Reflection: a beat that proves
     two things on one page pays for both on its slowest runner; the process fix is that a beat whose lap log shows its
     setup costing more than half its budget is split before its timeout is read as a game bug.

D+6. **A spell's impact leaves a mark on the floor and a burst of voxel debris** (`render/impactGrammar.js`,
     `render/ImpactPools.jsx`, `render/impactMarkMaterial.js` and its node twin). Why: feedback-grammar M6; a hit
     ended in a flash and left the world as it was, so a fight left no trace of where it was fought. Each element has
     its own mark (scorch, frost, a lightning star, an arcane ring) and 6 to 10 cubes in its palette; the mark sits on
     the floor under the impact (none for a hit more than 3 m up) and fades over its own life. Two instanced draws hold
     at most 24 marks and 160 cubes, recycling the oldest, hidden when nothing is live, and loaded in the spell chunk,
     so the index does not grow. Debris is seeded per impact and capture shows it at a fixed 220 ms age, so lookbook
     cast frames hold still. Reflection: the row waited six weeks on a size worry the lazy spell chunk had already
     answered; the process fix is that a deferral naming a budget states the budget's figure and re-reads it at the
     next unit in its area (rule added to `.claude/rules/registry.md`).

D+7. **The lookbook matches a drawn mob to its own mob, not to one nearby** (`render/lookbookSeam.js` frame(),
     `render/MobModel.jsx`, `scripts/visual/_lookbook.mjs` combatVerdict). Why: frame() took the first live mob within
     1.5 m of a model as the one it drew, so a model left standing where the next mob was staged read as valid, and the
     shipped control (a stray at 1.7 m) could not see it. MobModel's group now carries its entity, frame() calls a model
     live only when that entity is live, flags a second model of one mob as a twin, and the verdict calls a twin or two
     staged mobs in a mob shot invalid. Since the identity match would call a model drawn where its live mob stood earlier
     valid (the stale pig of REVIEW:w3a-pr-a:stale-model-in-one-frame, about 1 then 1.7 m from its pig), frame() also
     reads each model's drift from its mob and the verdict calls one past 0.5 m invalid: capture copies the place every
     frame. The unit gate plants a ghost 0.2 m from the staged mob, a twin on it and a hound drawn 1.7 m short; the
     live run's control is unchanged. Row REVIEW:w3a-pr-a:frame-matches-by-proximity closes. Reflection: a match by
     position was chosen because the model had no handle on its mob; the process fix is that a probe matching drawn
     objects to state reads an identity the draw carries, which `.claude/rules/game-code.md` now says.

D+8. **The played First Night's takes publish their frames to a ref a cloud session can read**
     (`.github/workflows/first-night-awaiting.yml` played job, `scripts/ci/look-prune.mjs`). Why: J1 uploads its
     verdict, hero frame and a frame every 30 s only as an artifact, and the cloud sessions' network refuses the
     artifact host, so REVIEW:w3a-first-night:j1-verdict and h1-flame-verdict (does the night read as a siege, does the
     draining flame earn its place) could never be judged from here. Each take now pushes first-night.json, hero.jpg
     and its frames at 800 px to `refs/first-night/<head sha>-take-<n>`, as look.yml does for the look sheet; the
     prune deletes them with the look sheets after 60 days. Reflection: two MED verdict rows sat open on evidence
     that existed but could not be reached; the process fix is this publish, and the rule (game-code.md, Looks) that
     names where a session reads it.

D+9. **Night 1's pairs come 24 s apart, not 20** (`night/siegeDirector.js` NIGHT_ONE_GAP_UNITS 60, supersedes the
     20 s of D+3). Why: J1 on 40ac478f read 67 and 58 s engaged against the brief's 60, every other beat and band in
     place (lowest health 49 % both takes, the flame low 0.50 and 0.75, no deaths). Each pair was still fought alone,
     and from 16 to 20 s about half of the added time showed up as engaged, so 24 s should put both takes near 66 to
     70 s; the captain now comes at unit 500 of the night's 600, still 40 s before dawn. Row
     REVIEW:first-night:j1-engaged stays open until two takes of one head read 60 s or more. Reflection: the tuning
     moved by the smallest step that cleared the mean, and the second take showed the floor needs the spread cleared,
     not the mean; the process fix is that a tuning against a two-take floor aims the worse take past it, which the
     note on NIGHT_ONE_GAP_UNITS now records with each step's takes.

D+10. **A merge from main keeps a row this branch closed, though main still holds it open** (`scripts/dev/land.mjs`
     collapseAfterMerge). Why: landing #137, the merge left REVIEW:first-night:j1-pressure twice and the collapse kept
     main's open copy because main is what landed, so the push gate refused a reopened row and the landing stopped
     for a hand fix. Main's copy now stays only when no other copy is further along. Reflection: the collapse trusted
     main's copy for every field, when "closed is final" already ranks the state; the process fix is this rule in the
     tool, with a gate built from the #137 case.

D+11. **Under the ember bar, each unlocked verb has a chip with its key, lit once the bar pays for it**
     (`ui/EmberBar.jsx`). Why: the price marks gave each price a place but no verb, and on a phone's 30 px track the 25,
     30 and 35 sit within 3 px, so a player could not tell which verb the bar can pay for; the four retired bars named
     theirs. The chips carry the key a keyboard presses and the touch Aspect ring shows (V, Z, X, R by price), in 10 px
     type on 14 px chips; the fuse rides the snare's key and keeps its mark. hud-at-rest reads the chips' keys, lit
     states, size and spacing at every layout beside the marks. Row REVIEW:w3a-pr-b:ember-marks-name-no-verb stays
     open for a judged frame of each layout. Reflection: the row waited six weeks on a 30 px layout question the e2e
     that already sets all four talents could answer; the process fix is that hud-at-rest logs the chips' boxes at each
     layout, so the frame judgement has its numbers.

D+12. **Night 1's waves 2 and 3 carry 1.8 of a husk's health, not 1.4, and J1 reports its pressure by wave**
     (`night/siegeDirector.js` NIGHT_ONE_MARCHER_SCALE, `scripts/visual/first-night.mjs` pressure.byWave). Why: on the
     merged head (8c63a209, pairs 20 s apart) J1 read 56 and 45 s engaged, under the 67 and 58 s at 40ac478f, so four
     gap changes since 12 s have moved the engaged time less than take-to-take noise; the gap is spent as a lever. The
     same takes' 10 s trace showed the levelled bot at 80 % or more in waves 2 and 3, idle at the fire for about 40 s of
     each 72 s wave: those waves were the slack. A tougher marcher there lengthens each later fight and makes the night
     harder as it goes, with wave 1 (where the 43 to 49 % low came from) unchanged. Reflection: the gap was tuned on the
     night's total alone, so a lever that moved only noise looked like progress for four rounds; the process fix is the
     per-wave lowest health and engaged seconds in first-night.json, so the next change names the wave it means to move.

D+13. **A skeleton's arrow stops at the ground it meets, and an archer holds its shot at a player it cannot see**
     (`game/enemyProjectiles.js` stepEnemyProjectiles `blocked` and arrowLaunch, `world/mobFloorProbe.js`
     makeSegmentProbe, `systems/EnemyProjectileSystem.jsx`). Why: arrows flew through terrain and placed blocks, so a
     player sealed in a shelter still took 15 a shot, which made the First Night's build-a-wall answer false against
     archers. Each step now casts the slice it flew against fixed colliders (terrain and placed cells, not debris or
     mobs); a wall spends the arrow, and a hit within reach still needs a clear line from arrow to player. The shot
     leaves from the archer's chest, not its feet, and is not loosed when the chest-to-player line is blocked. Gates:
     enemyProjectiles.test.js (a wall spends the arrow, no hit through a wall within reach, no shot behind a wall),
     mutation-proven. Reflection: the worker already had hasLineOfSight for cover, yet the arrow it launched read no
     terrain at all, so one half of the archer knew walls and the other did not; the process fix is that the arrow and
     its launch take the same `blocked` probe, so a later change to what counts as solid moves both together.

D+14. **The healer mends only when calm** (`input/talk.js`, gate `kindle-talk-gates.test.jsx` "the
     healer mends only when calm"). Why: G beside the healer restored all health and mana on every press, so a fight at
     the village could not be lost; since D2 (9654bd2f) the heal follows the rule regeneration keeps, refused while a
     hostile is near. This records that limit as the answer to AUDIT:verbs:healer-unlimited-instant-heal, which closes
     on this item. Reflection: the fix landed in a commit whose item named only the cold Hearth, so its audit row stayed
     open for days and nearly took a second fix; the process fix is that a change which answers an open row names that
     row in its DECISIONS item, where the registry's S9 check can find it.

D+15. **The dragon's lava burns only the ground it was cast on, and the fireball, the lava and a skeleton's arrow say
     where they hit from** (`game/dragonMoves.js` lavaBurns and the lava move's radius and reachY,
     `render/BossEntity.jsx`, `game/enemyProjectiles.js` landed). Why: the lava read only horizontal distance from the
     camera, so a player on a 4-block pillar above the ring took its full 66; it now bounds height as the fireball
     does (2 m: a jump does not clear it, a pillar does), read from the player's feet. The three hits passed no
     position, so each kicked the camera straight back with a dark edge glow; they now pass the fireball's burst, the
     zone's centre and a point 4 m back along the arrow's flight. A returning dragon's fireball and lava now scale
     with its tier as its bites and roar do (`game/bossTier.js` tierDamage, 20 % a return): the spec named phase
     damage only, and a flat 18 left the far moves the safe answer to a harder dragon. Gates: bossTier.test.js
     tierDamage, dragonMoves.test.js lavaBurns (pillar, under, jump, outside) and enemyProjectiles.test.js (a landed
     arrow's source), mutation-proven; the frame loop's call is pinned in attack-telegraph-gates. Reflection: two
     audit rows named the same two call sites a month apart, and the move table already held the fireball's height
     rule the lava lacked; the process fix is that a move's hit test lives beside its numbers in DRAGON_MOVES
     (lavaBurns next to diveBombLands), so the render loop carries no hit geometry of its own.
