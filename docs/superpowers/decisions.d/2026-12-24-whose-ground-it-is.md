# Whose ground it is, in a world open to strangers

Reverses one line of `2026-12-24-worlds-that-lead-themselves.md`: that nobody else builds or digs within 3 m of anything built. Each block
shut the ground round it, so one player with a block every seven metres shut all the land round the village in seconds.

Now (`frontend/src/open/rules.ts`):

- The land lies in plots of 8 m by 8 m. A player has 24 of them, whichever they build on first; what they build there is theirs from the
  first block. A plot with a house on it takes the place of one with a block or two.
- The 3 m round it are theirs too once twelve of their blocks stand on that plot.
- Past those plots nothing is protected, however much of it there is: anybody clears it. (Until the evening of the same day twelve blocks on
  a plot stood as their builder's anywhere, and one new key walled the whole village in with heaps of twelve.) A chest is its owner's anywhere.
- A key is free to make. So for a player's first hour of building it is 4 plots (a house of nine metres anywhere) and 2,000 cells. Who was
  here before has it all.

**Nobody is shut in, by however many** (`frontend/src/world/common.ts`). A limit for each player ends with the number of players, and a name is free.
So there is ground where nobody builds or digs at all: the village, and four straight ways out of it, 12 m wide and 200 m long, north, south, east and
west. No wall, roof, pit or moat closes those. From the village's edge at 44 m out to 60 m the land itself stays whole, so that whoever runs out of
the gate falls into no pit; houses may stand there and trees be cut. A belt where nothing is anybody's was the other choice: it would have
left every house next to the village to whoever wants to break it.

**Nobody comes back into a wall or a pit.** The fallen rise at the Hearth: a page does not know whose a lantern is, and one may stand at the foot of a
pit. Who comes back stands where they stood unless another has built within 8 m of it or dug within 2 since; in their own house, only what touches
them counts. Otherwise they come in at the Hearth.

**A lantern keeps monsters off 8 m here, not 16.** Lanterns set 16 m apart would have ended the fight for everybody round the village.

**What comes and goes is told once a second** (`frontend/src/net/worldSync.ts`): each cell by itself, lanterns by the 32 m they stand in. The builder is
answered at once and refused nothing for it.

Nothing more is kept: whose plots are whose is worked out from the cells when a world wakes. One player shuts at most a seventh of the land
within 100 m of the village, a new one a twentieth. Not held: somebody who comes back under key after key,
four plots each, takes land for building but closes no way; whoever stands in the open while another builds a house right round them has "Back to the
Hearth"; and once a world has slept, who was new in it is no longer.
