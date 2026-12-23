# What comes late is asked for again, and the title waits for nobody

Decided: every part of the game that is its own download goes through `frontend/src/utils/late.ts` (`lazySlot`, `surely`,
`onceRetrying`); a bare `React.lazy` is a lint error with four named exceptions. And a landing is held when anything the page's
entry imports reaches three, Rapier or React Three Fiber.

Why: reading the whole code on 23 December showed both rules had been broken without anyone seeing it. The controller's file
imported the fight to ask whether it was ready, so the title waited for the 3D engine (770 KB) again, as it had before the title
was split off that morning; the bundle check said so in every run, as advice nobody read. And the powers, the new fight, the
arms, the beast, the night and the creatures were each fetched once: one lost request on a train took them away until the page
was opened again.

The controller now knows only what the scene lends it (`padPlay` in `input/gamepad.ts`). What the bundle weighs is still advice.
