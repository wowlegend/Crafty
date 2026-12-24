# Whose ground it is, in a world open to strangers

Reverses one line of `2026-12-24-worlds-that-lead-themselves.md`: that nobody else builds or digs within 3 m of anything built. Each block
shut the ground round it, so one player with a block every seven metres shut all the land round the village in seconds.

Now (`frontend/src/open/rules.ts`):

- The land lies in plots of 8 m by 8 m. A player has 24 of them, whichever they build on first; what they build there is theirs from the
  first block. A plot with a house on it takes the place of one with a block or two.
- The 3 m round it are theirs too once twelve of their blocks stand on that plot.
- Past those plots, twelve blocks on a plot are still theirs and nobody else breaks them, but they shut no ground. Fewer are anybody's to clear
  away. A chest is its owner's anywhere.
- A key is free to make. So for a player's first hour of building it is 4 plots (a house of nine metres anywhere) and 2,000 cells. Who was
  here before has it all.

Nothing more is kept: whose plots are whose is worked out from the cells when a world wakes. One player shuts at most a seventh of the land
within 100 m of the village, a new one a twentieth. Not held: somebody who comes back under key after key, four plots each.
