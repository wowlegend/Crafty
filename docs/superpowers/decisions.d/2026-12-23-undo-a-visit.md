# A visit can be undone

- **Friends dig in the host's world for real**, and the autosave writes it within seconds, so a house pulled down was gone
  for good. As the first friend is let in, `net/beforeVisit.ts` keeps one copy of the world; the World Manager offers to put
  it back, and closing the world says so.
- **The world goes back, the player does not.** Land, builds, chests, shrines and nights are the copy's; the character, the
  bag and the quests stay as they are now. What was put into a chest during the visit goes with it, and what was taken out
  is there again: a duplicate in one's own world harms nobody, a lost level would.
- **One copy, of the last world opened.** A drop, or closing and opening again within three hours, is the same visit and
  keeps the first copy: a friend who wrecks a place and comes back must not overwrite the way out.
- **A copy never costs a save:** when a save does not fit, the copy is dropped and the save tried again (`writeWorld`).
- Not done: nothing stops a changed page from digging from afar or in a mission's stone. The undo covers what it breaks.
