# The statues hold secrets, and nothing points at them

The land between the missions had seven carved statues and nothing to do at them. Each kind now gets one thing to find,
built whole before the next. The owl is first: from dusk its eyes open and light a golden mouse in the grass; it runs three
times, the owl's eyes follow, and it goes to ground where a chest comes up.

- **No card, no compass needle.** Its eyes show from 240 m after dark; that is the invitation. A line says it is asleep by day.
- **The prize is a choice of runes**, once a world for each kind of statue, and coins at the others: the world has no end
  of owls, and a rune at each would outrun levelling.
- **Nothing is stored but a count** (`missions.secrets`, by the statue's chunk). Where the mouse hides comes from the
  world's seed, so friends chase one mouse. The leader counts; each browser pays its own player.
- Code: `src/missions/secrets/`. The next statue is a file beside `owl.ts`.

The second is the fallen king: he asks three riddles, and the answer to each is a spell cast at his face (fire, frost,
storm). He says when a player has not the power yet, so he is a reason to come back. An answer is read off where the player
aims at the cast, not off what the spell hits: storm hits nothing on its way, and a thumb is not that exact.

The third is the sleeping head: its breath is rising air for the kite (`mission.air`, asked beside `updraftAt`), and five
lights hang in it, to be caught in one flight. The column stands clear of the head itself, which a kite in the first version
flew into. The air stays after the prize is taken.

## The kneeling knight (added the same day)

Bow, and a man of stone gets up for a duel. He guards between his blows; his spent blow, a held blow or his back opens him.

- **A monster of its own kind, `sworn`**, that only this place stands up (weight 0, registered with the missions). Its moves in
  `game/mobMoves.ts` are named for a hero's greatsword recordings, so the tell the player reads is the recording itself.
- **The guard is the missions' crust**, worked out on each browser for its own player: a friend behind him gets through.
- **The great ruin nearest home is now always the knight** (`landmarkDesigns.ts` WATCH_M): left to chance he stood 1.4 km off in
  the usual world, where nobody would meet him.

## The seven stands at home (the same day)

Behind the great ring stand seven empty stands. Talk at one gives a hint at where its statue is, so a player has a reason to go
looking; a statue whose secret is out comes home to its stand as a small one, the next time somebody is home to see it.

- **The prize for all seven is a fall that does not happen, once a day**, and the lights over them go out until morning. A rune
  would have been an eighth of the same.
- **The small statues are the great ones' own carvings**, cut to 2,400 triangles each by `scripts/art/small-statues.mjs`: the far
  models are too coarse to stand beside.

## The lions, the forest spirit and the skull (the same day: all seven hold something)

Each asks for one thing no other place asks: walk backwards, do nothing at all, blow cold air up a nose.

- **What the lions judge is where the picture looks**, not which way the hero's body faces: seen from behind, the body turns to run.
- **The spirit counts on each browser** and asks the leader once it is done, as the kite's dreams do.
- Films stand their camera by `eyeAt` (kind.ts), which keeps it out of the hillside.
