# The powers, from scratch

Kevin, Dec 23: the spells, their tiers, the four Aspects, the talents and the relics came from weaker models; rip them up as you want. One system takes
their place, in `frontend/src/powers/`. It is the game's magic for everybody; `?powers=steel` (or `weave`, `pull`, `wild`, `many`) dresses the hero in one whole family to try it.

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

- **A level gives, a page chooses** (`book.ts`): fire from the start, frost at 2, storm at 3, void at 5, and from 2 to 8 a place opens with a choice of three
  runes for it. From 9 on each level is one more choice; a second copy makes a rune greater. No points to spend, so nothing to waste.
- **Old saves lose nothing.** Every talent rank, spent or not, is a choice of a rune; all four elements are open; the old ranks are kept in `runeBook.was`.
  The beast is everyone's from the first fire, and binding comes at level 4.
- **What a monster holds crosses to friends** (`net/holdSync.ts`): one message with the marks and their ends, whoever lit it. Fire wounds only where the
  monster is run.
- Lodestone and Prism Shard moved the void hand and the imbue, which are gone; each is now a rune that takes no place.

What was tried and dropped: mixing elements by hand (too many presses for a thumb); fire that melts ice (undoing a friend's work; it bursts it now).
