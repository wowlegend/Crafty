# The powers, from scratch

Kevin, Dec 23: the spells, their tiers, the four Aspects, the talents and the relics came from weaker models; rip them up as you want. One system takes
their place, in `frontend/src/powers/`. Until its store and the old saves' conversion are in, it comes with `?powers=steel` (or `weave`, `pull`, `wild`, `many`).

- **Three rules** (`states.ts`): what holds an element passes it on by touch; water, fire, storm and frost react when they meet; a breaking blow (a heavy, a slam,
  a thrown body) bursts out what a body holds, onto everything near. So a fight has a beat: light it, grow it, break it.
- **Four keys.** Tap is the quick spell, at once; held and let go is the great one. The last one cast is in the blade.
- **Seven runes round one Heart** (`runes/`): one for each thing the player does (blow, heavy, spell, great spell, dodge, guard, kill), from five families. A rune
  changes what the deed *does*, never only a number, and any mix is a build.
- **Only steel feeds mana,** and a break uses the light up: a spell that paid for itself would have been the whole game.
- **No cooldowns, no tree, no buying spells.** A tree hides from its root what you will become; a cooldown makes a child wait.
- **The old rules stay under it:** every wound goes through `damageMob`, every shove through `slideMob`, every ice through `game/frost.ts`.
- **Weight is in one file** (`weight.ts`): the recorded crack and low end, the view, a blink of stillness, once for all that goes off together.
- **Storm is blue-violet and nothing is gold.** Gold means mended.
- **Two sets of shaders** (`fx/node.ts`, `fx/classic.ts`) draw the same pictures from the same few thousand quads in five draws (`fx/draw.ts`).

What was tried and dropped: mixing elements by hand (too many presses for a thumb); fire that melts ice (undoing a friend's work; it bursts it now).
