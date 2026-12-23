# A thing in a shared chest is one thing

- **What crosses is a name the game knows** (`data/items.js` `isItemName`, built from the item and block tables), so potions
  and swords keep, a new item needs no line here, and nobody's own words reach a friend's screen.
- **The bag moves first, the host decides.** What a chest did not take from a friend's bag, or did not give, comes back on the
  host's answer (`x`) and the bag is put right. An answer that never comes, because the host is gone or the line was dead
  when they left, counts as a no: the thing stays in the bag (`giveBack`). The other way round lost it whenever a connection died slowly.
- **A friend cannot break a chest that holds something.** An empty one goes with its cell.
- Left as it is: a friend who takes a doubled thing and uses it up before the answer comes keeps the use of it.
