# 2026-12-24: the opening is a recording, up to the player's own cut

A new player pressed Start and looked at one line on black until the opening film could be made: 12 seconds on the better of the rented Macs, 14 to 23
on the slower one. It needed the ring, a dragon that no other minute of the first hour needs, half a village and the missions' chunk before its first
picture, all on a page that was busiest just then.

- Its first three cuts (the ring, the dragon, the dead fire) are the same for everybody, so they are a film of the running game
  (`src/night/recorded`), made at the best picture there is, and it plays from the press on Start. A browser goes on showing a film while its page stands
  still, and its lines run as animations of the browser's own beside it, so the stops of a first visit are behind both. The last cut is the player's own hero where they stand, and the game makes that one, once the land
  and the hero are there; until then the film's last picture stands.
- The dragon is no longer fetched for it. Where no browser can play the film, or it has not begun four seconds after the press, the game films all of it
  itself, as before (`night/opening.ts`).
- Under it nobody misses a frame: the canvas draws twelve a second and what gets ready no longer waits for one (`utils/turns.ts`).
- A change of the ring, the dragon, the hearth or the light over them wants the film made anew: `scripts/visual/opening-film.sh` says how.
