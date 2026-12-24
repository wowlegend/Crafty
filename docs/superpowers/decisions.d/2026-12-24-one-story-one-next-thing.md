# One story, and one next thing to do (2026-12-24)

Kevin: "Make the missions and storylines more clear, it's still a bit confusing what this game is about and what you're supposed
to do." Four readers who had never seen the game played its first ten minutes from the screens alone. None could say what was wrong
in this world, who they were, or why they did what they did, and each was offered five to nine things to do at once.

**The story.** A great ring of light kept the dark away. The Shadow Dragon broke it, and the last fire went out. The player is the
fire's new keeper: light it, hold it one night, mend the six places that fed the ring (the dragon falls after the fifth), and the
dark goes. Every line in the game that touches the plot was reworded to say this and nothing else.

- **`game/road.ts` alone knows what is next.** The line under the compass, the compass, the Journal, the settlers and everything
  that waits its turn ask it. The six beats of the old quest spine became three (Pike, Mara, the night), a Talk each.
- **Until the first night is behind the player nothing else is brought up:** no feats, shrines, lair, chests, tips or side stories
  (`settled`). The villagers' own stories wait for the first piece of the ring, and so does the Rift.
- **The beginning is a film of 14 s** (`night/opening.ts`), once, at a cold Hearth: the ring whole, the dragon breaking it, the dead fire,
  the hero. A press ends it. A friend who joins a world does not see it.
- **The night can be called** at the fire, so a new player who is ready need not stand and wait for it.
- **The ring is the count.** Six arcs beside the line, 0/6 in the Journal, and each mission done sends the player home to see its
  piece rise; the next place is not announced before that, or for 90 s.
- **Settlers say something of what the player looks for now** in place of tips about keys.
- **The powers wait too.** Runes to choose, binding a monster and the third and fourth element are told of after the first night, and the first crate
  shows what it held with no odds or shop around it. Three new players in a row had named that pile as what would make them stop.

A save from before keeps its place: past the first night if it had got that far, else at the beat it stood at.
