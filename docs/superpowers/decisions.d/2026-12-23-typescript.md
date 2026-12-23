# TypeScript, a file at a time, and a lint eight times faster

Kevin, 2026-12-23: "Should the entire codebase be rewritten to rust or typescript or rune or some other latest sota /
future-proof language ?" No rewrite. TypeScript, because half the code calls three.js and React directly; new files first,
then what every other file is built on, then whatever is being rewritten anyway.

**All of `src/` is TypeScript since the end of that day**, but for the service worker, which the browser runs as it is written. It
took eight hours, five parts at a time, while everybody went on landing. `npm run types` is TypeScript 7 over the game in three
seconds, in `npm run lint` and in the commit hook, and main has no mistake in it.

**On the way there it compared with main instead of keeping a baseline file** (`scripts/dev/types.mjs`, gone with the last
JavaScript): the same check ran on the commit the branch had left main at, and only what the branch added failed it. A baseline
file would have conflicted in every second PR. JavaScript was read loosely and only facts were reported, not the checker's guesses
at a shape nobody had written down: over 70 landed PRs that made 16 reports of 84, and kept the one real mistake.

What it found in the code as it stood:
- `rapier.BodyType` does not exist, so the test for a wall between a sound and the player threw every time, and Rapier takes a
  throw for a yes: flying rubble counted as walls and muffled what was behind it.
- `wardAt()` had stopped returning an object, so the bell cave's walls no longer won over what an old save had dug there.
- the store has no `playUISound`, so a friend knocking or joining made no sound.
- `tMission` is not in the store, so the storm pup's growth notice called an unnamed pup "Pup" in every language.

And while files moved, from writing down what a thing can be:
- a weapon's heavy is one of six kinds, each with its own measures (`game/weapons.ts` `Heavy`). A spear's and a hammer's were
  read as a cone with an arc of 0, so neither could land on a friend in a friendly battle, and a thrown axe left before a
  mission's power was asked, so the bell's Toll and the shrine's flash never came with an axe in hand.

- the dragon's fall asked for `hurt:dragon`, which no bank holds, so it fell without a sound; and the crate panel handed its
  volume to a parameter that is the speed, so a legendary's fanfare played slow and low.

- an archer's arrow took 15 off the player whoever loosed it (the mind sent a number of its own and the arrow another), so an
  elite's or a far land's archer hit no harder; and the arrows named no archer, so two at once counted as one. The siege's
  crowned marchers wore their crest and paid double, and were as weak as the rest: `scaledStats` was never asked for them.
- the first session's tips were sentences, not keys, so they were English in every language.

- creatures: a bound one kept the heading it was bound with (nothing wrote `rotation` on an ally), six of their skills measured
  to the dragon's middle and could not reach it from where the squad stands, and a slow with no damage never reached a
  creature another player's browser runs.
- the hand: what a click does was decided without the friend in a friendly battle, and without a monster more than two
  metres up or down a slope, so it dug or built instead of striking.
- a table read by a name it does not have: `fire` where the sparks know `fireball`, a mission called `pirate`, a reason for going
  home with no line, snow and cactus with no look in the bag.
- the dragon's takeoff and rage carry `hit: 0`, and the rule that armour leaves at least 1 made it 1.

**A move kept every other file's imports as they were** (`./x.js` finds `x.ts`), but where plain Node reads the file. Rewriting them all
touched 1,300 files and clashed with every open branch; without it the same 270 moves touched 70.

**A name that finds nothing fails in silence, so the names are types read off the thing they name.** `audio/voiceNames.ts` takes
every sound from the banks themselves, the recorded bank's JSON included; a missing one fails where it is asked for. The
dragon's voices are a `Record` of its moves, so a new move without a voice does not compile, and the test that looked is gone.
Notices got the same (`NoticeKind`). So did spells, blocks, biomes, creatures and their skills, refusals (`game/deniedReason.ts`) and the friends' words. Items and talents are left.

**How a move is checked:** strip the types from the new file and compare it with the old one, line by line. What is left is
what changed, and it fits on a page for thirty files.

**Types that arrive with a name are what make this worth having.** `useGameStore` was `any` to the checker; the store, the event
bus and `GameMethods` come first for that reason.

**oxlint in place of ESLint.** ESLint cannot read TypeScript 7: its parser needs TypeScript 6 beside it. oxlint reads both
languages by itself, has every rule we used but `no-restricted-syntax`, which is seven lines in `scripts/dev/lintRules.js`,
and takes 1.0 s where ESLint took 8.5. The findings on the whole repo were identical. 70 packages went.

**A file that moves is missed in two places**, and `tests/scripts/source-addresses.test.ts` names both: a spec that loads
`/src/x.js` by address gets a second copy of the module, and a tool that plain Node runs does not find `x.ts` behind
`./x.js`. The specs' own build serves `/src/x.ts` as JavaScript (`vite.config.js` specModules).

**A type is only as true as what is behind it.** The bus hands every subscriber four arguments; the type says a kindling carries
none. Moving `worldSync` on the type's word dropped the filter that took the empty ones out, and a guest would have heard no
dragon fall. A second reader who stripped the types and compared the code found it, no test did; `tests/net/two-players.test.js` holds it now.

**What a friend's browser sends is `unknown` until it is checked** (`net/messages.ts` `Heard`), and a save as it comes back
from storage may lack any field (`game/saveSchema.ts` `Stored`). `buildSaveData` can read only the store's own keys that also
cause a save, which a test used to trace.

**The game draws in Node** (`npm run draw`, `scripts/dev/draw.mjs`): three's WebGPU renderer runs on Dawn there, with Mesa's
software driver where there is no card, so a scene is a picture in 5 to 15 seconds and its pixels can be read by a test. It came
out of a trial of TypeGPU for shaders. TypeGPU won on its own terms (the same pixels and frame time, and it named six of six
planted mistakes where three's nodes named three of five) and is not used: new effects share wind, water and shadows with the
rest of the land, which are written in three's nodes, and two shader languages would split them.

**Rust, tried once:** the land's generator, ported and compared. The same land to the last bit, 3.9 ms a chunk against 4.3 in
a worker that is seldom waited for. Not worth a second toolchain.

**React's and three's own types are taken as they are.** For the JavaScript, a ref could be made with no type and a material
could wear any `uniforms`; both are off now, so a ref says what it holds and may be empty, and a material's uniforms are read off
the material that made them.

**Tried and not taken:** strict settings for the JavaScript (6,000 reports, nearly all "this parameter has no type"); renaming
everything in one go (thirteen sessions have files open); `noUncheckedIndexedAccess` (6,000 reports, nearly all a row of numbers read in a
loop; the 55 that read a record by a name were gone through, none a mistake); `exactOptionalPropertyTypes` (116, none a mistake);
`strictNullChecks` on the JavaScript (1,444 more, 244 of them read through, none a mistake). A file gets both when it moves.
