# One story, one next thing, and why so little is said at first (2026-12-24)

Four readers who had never seen the game played its first ten minutes. None could say what was wrong in this world, who they were or why they did what they did, and each was offered
five to nine things to do at once. Later three new players in a row named the pile of runes, odds and a shop as what would make them stop. So:

- **Every line that touches the plot says the story at the top of `frontend/src/game/road.ts`,** and that file alone knows what is next.
- **Until the first night is behind the player the game brings up nothing else** (`settled`): no feat, shrine, lair, tip, side story, choice of rune, binding or crate odds. Whatever new thing wants
  to be noticed asks `settled` first.
- **The beginning is one short film** (`night/opening.ts`); a press ends it.
- **Nights go on after the ending, on purpose:** there is play after the story. A line may be proud and may not promise a quiet night.
- **The giant sleeps until every place is mended and the dragon has fallen** (`mapped`, `missions/giant/run.ts`), or a player is told that the ring is whole with the dragon alive.
- **The screen clears itself:** what a fight drops is one line that counts, and the bars fade while a player only looks about (`ui/useHush.ts`).
- **One thing is told at a time** (29 December, after a play as a newcomer who had five lines, a sword and three stones in ten seconds): a held line comes when the one before is gone, what was
  just won stands alone, and the first choice of runes, which does come before the first night, rises when all that has been read (`ui/useNotices.ts`, `powers/stones/stones.ts`).
