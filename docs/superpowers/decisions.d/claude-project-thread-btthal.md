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
