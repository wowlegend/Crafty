# One number a body

A fight with four monsters used to leave a dozen numbers piled over their names and bars, each flying off by itself, with "Counter!" and
"!" among them, and a flat ring on the ground for every blow. `frontend/src/fight/numbers.ts` replaces `render/hitMarks.ts`.

- **One number stands for one body.** Blows within half a second of the last run it up. A great one (`big`) is told by itself: it takes the
  number's place, larger and in amber. A burn, and what allies and friends do, is a small number of its own.
- **It stands beside the body**, out to the side at the chest, and never rises. It looks for the place that covers least: heads with their
  names and bars, the hero, the name at the top of the screen and the other numbers are kept clear of.
- **It is laid out in screen pixels**: about a twentieth of the screen's short side, 19 to 38, so a phone's is as large to the eye as a desk's.
- A word said of a blow ("Counter!") stands over that blow's number.
- The rings on the ground are gone, and `damageMob` has lost the argument that asked for them.
