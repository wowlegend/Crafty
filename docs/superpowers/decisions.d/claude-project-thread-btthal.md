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
