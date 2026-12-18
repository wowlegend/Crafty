## 2026-12-18 (REVIEW:w3b:row25-callers-unit-blind: the spell's burn and the creatures' skills) — [LOOP]

D+1. **A spell bolt's hit and a creature's skill reach the dragon through pure steps** (`game/bossCombat.js`
   `spellOnDragon`, `game/creatureSkills.js` `creatureSkillCasts`). The last two frame-loop reads of the dragon move
   into node-run steps, as items 820 and 821 did for the slam, zones and squad: `dragon-reach-gates` burns the dragon
   with a fireball in reach, misses it past a sphere's reach, and has a scorchnewt's skill land only on a grounded
   dragon (mutation-proven). `ON_THE_GROUND` is one export the three ground-bound callers share. The boot ceiling
   rises 72 B for the bolt's step. **Reflection:** five callers moved over two items with the same pattern; a caller
   that reads a shared list inline is now a review smell, and the row closes in node with its browser half on
   W3B:dragon-e2e-mutants-unrun.
