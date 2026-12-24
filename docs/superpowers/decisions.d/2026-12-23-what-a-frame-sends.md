# Making a frame cheaper: what was tried and left out

What was built says so where it stands: `render/quickDraws.ts`, `pieces.ts`, `uniformArena.ts`, `stagedDraws.ts`, `shadowSchedule.ts`. These gave
nothing (three r188, December 2026):

- **three's render bundles.** They skip the calls that record a draw, a tenth of what deciding it costs, and three still looks at every object.
- **Skipping trees, rocks and land hidden behind other things.** In five places 4 to 25 in a hundred of 300,000 triangles were hidden: far less
  than what a shaded point costs. Fewer points is the lever (`render/pixelBudget.ts`), and half of them shows where two thirds does not.
- **`useDeferredValue` round a mission's site.** Every other update of the scene starts a deferred mount again from nothing, and in play there is
  always one: the site took seconds of work and never came.

Two prices paid on purpose: a far monster's shadow moves in steps of up to a tenth of a second (the sun's cascades take turns), and a thing
seen for the first time may come a tenth of a second late.
