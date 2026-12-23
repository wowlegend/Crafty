# The code has a shape, and it is written down

Decided: the layers and the shape of a part of play in `.claude/rules/structure.md`. The two files everything ran through are split
first: the player (`src/Components.tsx`, 1,850 lines, now `src/player/`), then the store. A full rewrite was not chosen.

Why: the whole source was read on 23 December for how it hangs together. It was better than its size suggests: the parts built since
July already have the shape the rule now names, and only two groups of files import each other in a ring. What was wrong was the middle:
one frame of 960 lines that every part of play had a hand in, one store whose creator is 1,400 lines, and some twenty files at the top
of `src/` from before there were folders. A rewrite would have thrown the good parts away to fix two files.

The player's split changes nothing a player could feel. Old and new were run through the same seeded play over real physics, on land
and at sea (walking, swimming, riding, the kite and the hook, the ship, the beast, binding, blows given and taken, deaths, films,
panels), at 30, 60 and 120 frames a second and through hitches: every place, turn, sound and store write of every frame was the same.
One thing is better: a swing, a spell and a step along the hotbar redraw the hands alone, where they redrew the whole player.

The store is still one store under one name, for everything reads it by that name and one subject often writes another's (a night empties
the ember, a blow wakes the beast from its form). What was one creator of 1,400 lines is seventeen subjects of 15 to 230, each with its
own types, and what a save turns back into is a function of its own that writes nothing (`store/load.ts`). Old and new were given the same
32,000 random actions, 450 of them loads of whole, old and broken saves: every write, event and stored byte was the same.

The two rings of imports are gone: the store knows the session and the clock by two small files that ask nothing of anybody.
