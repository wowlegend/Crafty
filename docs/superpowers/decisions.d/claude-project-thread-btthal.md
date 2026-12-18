## 2026-12-18 (W3-B, the dragon in flight and the melee on it) — [LOOP] flight e2e, heavy chain gate, chest on a phone

D+1. **The heavy chain on a staggered dragon is proven by a gate through the real Player, not a browser case**
     (`tests/gates/dragon-melee-wiring-gates.test.jsx`). The gate mounts the real Player on real Rapier and swings
     by T keydown and keyup: a swing aimed at the head, the chest or the hips lands on the dragon's hit points, a
     swing with no point ahead misses, and on a staggered dragon three light taps leave the chain at 0 while three
     heavies knock it down. Why: a browser case would wait a full stagger window per heavy on a software GPU, and
     what it proves is the wiring from the swing to damageBoss, which a gate reaches in under a second. Closes
     REVIEW:w3b:melee-wiring-untested. Reflection: the row sat as "untested" because the only harness named in
     the plan was e2e; the process fix is to ask first whether the real Player harness reaches the seam.

D+2. **The touch parry gets no dragon e2e of its own.** `touch-dodge-gates` proves the touch button sets the same
     dodge intent as Shift, and `dragon-fight.spec.js` K1 proves that intent staggers the dragon; a third case
     would join two proven links at a full browser boot's cost. W3B:dragon-flight-e2e closes on the free flight,
     the phase-0 dive and the staggered landing once CI runs them green. Reflection: an acceptance list written
     before the gates existed named a case per input; the process fix is to read the acceptance against the gates
     that landed since and cut the links already proven.

D+3. **The chest panel scrolls on a landscape phone and closes on a tap of its backdrop**
     (`ui/ChestInventoryPanel.jsx`). The outer layer scrolls and an inner wrapper centres the card, the pattern the
     other panels use, and a press that begins and ends on the backdrop closes the chest; a drag out of the card does
     not. Why: at 750 by 340 the card was taller than the screen and centred, so its close sat above the top edge and
     the chest could not be shut. Closes AUDIT:replica-1101:4-ui-13. Gate: modal-surface-gates, through the real
     MenuSystem, mutation-proven (CB1, CB2); panel-overflow.spec.js taps the close and the backdrop on two phone sizes
     (written to kill CB0 and CB2, not run locally). Reflection: the chest drew its own backdrop, so the panel-overflow
     pass that fixed the shared one missed it; the process fix is to check every panel that centres its own card:
     the Forge and the merchant share the layout and wait on a measurement (REVIEW:ui:forge-trade-landscape-phone).

D+4. **prepare keeps the branch's edit of a registry row main never touched** (`scripts/dev/land.mjs`
     collapseAfterMerge). The union merge repeats a row edited on one side only when a neighbouring row changed on
     the other, and the collapse kept main's copy, which was then the merge base's: #138 lost three notes this way
     (relic power, J1 engaged, shard headroom) and they were restored by hand. The collapse now reads the merge base
     and keeps the branch's copy where main's equals the base's, unless that would reopen a closed row. Gate:
     land.test.js, mutation-proven (LB1, LB2), and a replay of #138's merge keeps all three rows. Reflection: the
     collapse was written for rows edited on both sides and its tests only built that case; the process fix is to
     test a merge helper against the one-sided edit, the commonest case union produces.

D+5. **The horn sends the day's prowlers off, and night 1's pairs come 28 s apart** (`night/siegeDirector.js`
     hornSweep, NIGHT_ONE_GAP_UNITS 70). At nightfall every natural, unprovoked day hostile more than 30 m from the
     player is retired through the death dissolve; animals, mobs already hunting the player and the siege's own stay.
     Why: twelve played J1 runs since 08b130bf left 2 to 10 day hostiles near home, and that draw, not the director,
     decided night 1: with 2 the defender held above 73 %, with 10 and 7 (J1 on 888d9808) the bot died once and three
     times. The waves alone held 54 to 58 s engaged, under J1's 60 s floor, so the pairs spread from 24 to 28 s; the
     captain comes at unit 520 of 600. Gates: siegeDirector and siegeRun tests, mutation-proven (SW1, SW2, SW3, GP1).
     Reflection: the swing was first blamed on #140's new land, but the biomes and ground near home are the same
     before and after it; J1 had passed on runs whose day happened to leave few hostiles, and two takes per run
     could not show the spread. The process fix adds the world, spawnMob and mobTypes paths to
     first-night-awaiting.yml, so a change to what stands near home plays night 1 before it lands, and J1 already
     prints the day's hostile count in its trace for the next reader.

D+6. **The registry refuses a non-ASCII character written as a `\u` escape** (S1 in
     `scripts/ci/registry-harvest.mjs`). Why: a Python rewrite of #138's registry with json.dumps' default
     escaped the dashes and accents of 61 rows nobody changed, and a second commit had to restore them byte for byte.
     Gate: registry-clauses.test.js, mutation-proven (EA1, EA2). Reflection: a row rewritten by script is the common
     path and nothing checked its form; the process fix is this check, which names ensure_ascii=False in its message.
