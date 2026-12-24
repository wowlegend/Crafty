# A player's worlds come along to the new address

A browser keeps what a page saves under the page's address, and gives it to no other. So somebody has to carry it, and the player should not
have to know. (Kevin, 24 Dec 2026: "Yes, move it".)

- **By the address itself.** The old address packs the worlds, the hero, the settings and what was taught into the `#` of the new one, as a link to
  one's own worlds already does (`game/worldCode.ts`), and goes there (`game/newHome.ts`). Nothing of it passes a server. A hidden frame would
  have been simpler, but browsers give a frame on another site a storage of its own.
- **Saves go as they are**, fields that no version here knows included. A world is never made anew from its seed.
- **Nothing is taken from the old address, and nothing played at the new one is written over.** A world that was played on at both stands there twice.
  One that was played on at the old address alone goes on where it stands, or every day there would leave one more of it. What was deleted at the new
  address is not brought again. What had no room is left where it was, and the title says so, with the way there.
- **More than a link holds** (Firefox: a megabyte) goes in several trips. If one world alone is longer, the player stays at the old address.
- **The new address decides.** The old one asks it first (`public/home.json`), and with a no, or no answer in three seconds, plays the game where it
  was opened. So the move is made and taken back at the new address, without a version at Vercel, which may one day take none.
- **Who stays:** a friend with an invitation from the old address, whose door is there; whoever opened the game by its home screen icon, which would
  show the browser's bars from then on, and has a way there on the title; and `?stay`. `?move` goes before the new address is open, for a try.
