# The game times itself on the player's own device

- **A page of its own, `?speed`,** and not a panel in the game: its timers must stand round the page's frames before the
  game asks for its first, and its world must be nobody's. Both page storages are stood in for by copies in memory
  (`speedTest/borrowed.ts`), so that no rule about "do not save now" is needed anywhere in the game.
- **The graphics chip is timed from outside** (`speedTest/card.ts`), as Safari has no clock on it: frames are written with
  nothing sent, then sent at once and waited for. While they are held the game is told that the chip is done, and what it
  throws away is kept until they are sent, or the frames would be refused.
- **A range beside every number.** The same build differs by up to half from one run to the next on the shared Mac.
- **Nothing is sent.** The player copies the text. A server would gather numbers from every device without a paste, and needs
  a store, a rule for what is kept and the player's word; that is for when a hundred devices matter more than three.
- The three picture settings come last: the best one may be more than a phone's memory holds, and by then the rest is kept.
