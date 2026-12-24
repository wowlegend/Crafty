# A world open to strangers leads itself, on Cloudflare, and its bill has an end (2026-12-24)

A friend's world runs in its host's browser and is gone when they close it. A world that strangers share must stand when nobody
is there, and no player's page may have the last word in it.

- **Where it runs.** One Durable Object a world (`frontend/cloud/world.ts`). It runs the game's own host (`src/net/play.ts`) with
  nobody at its screen (`src/open/leader.ts`), so there is one set of rules, not a second game written for a server.
  `scripts/cloud/bundle.mjs` wraps it so that two worlds in one process share nothing.
- **Why not Supabase or another realtime service.** Those pass on what pages say. Here something has to run the monsters and refuse a lie, and
  where that runs is where the world is best kept.
- **Who has the last word.** The server: who is here, the land, what is built, the monsters and what kills them, the clock. A page may say
  eleven kinds of word (`HEARD`). It cannot make, move or remove a monster.
- **What a player owns stays their own page's.** Nothing changes hands: no trade, no drops for others, a chest opens for its owner
  only. So a page that lies about its bag enriches nobody else.
- **What is built is protected** (`src/open/rules.ts`): nobody else digs or builds within 3 m of it, or in the village; so many
  cells a player and a household (`2026-12-24-whose-ground-it-is.md`), 60,000 a world, and a hand gets five a second after its first six hundred. Twenty chests a player, 300 a world:
  whoever comes in is sent them all. A hole in the wild closes after three days. A crowded world lets go of what those built who
  have not been back for thirty, or for one when they played under ten minutes.
- **No words of their own.** Emotes, pings, and names from the game's lists. There is no text to moderate.
- **How many.** 24 seats. The hall fills a world to 18 and then wakes the next; the rest are for who comes back. At most 6 are agents.
- **What is kept:** for a player a number, a random key their browser made, where they stood and when; the cells and chests; the
  clock. No address, no name of their own. Saved every ten seconds and when the last one leaves.
- **Who comes in.** 32 sockets a world, 8 from one address (looked at, not kept). One who says nothing, too much, or stops reading is let go.

**The bill** (`cloud/budget.ts`; Cloudflare's prices as read today, past what the paid plan holds). A world awake for an hour is
half a cent; a player who plays for an hour, a thirtieth of a cent. The hall counts what all worlds use: 300 world-hours, 300 million
words and 3 million rows written a day, whichever comes first. Were all three used up that is under eight dollars; then the worlds say goodbye
and whoever comes plays alone. A quiet month stays inside the plan, which holds 868 world-hours. Rows are the dear part: one hand
that changed 600 cells a second would have cost fifty dollars a day, which is why hands have a pace.
Cloudflare's own spending limit is for a whole account, not one Worker, and stops them all; it also takes effect late
(developers.cloudflare.com/billing/manage/spend-management). So the end of the bill is ours, and theirs is an e-mail at most.

**An object is paid for until it may be put away.** The sockets are taken by `acceptWebSocket`, so that ten seconds after the last one left
nothing is paid. With `accept()` it would be a minute or two each time.

**Tried** (2026-12-24, Cloudflare's own server software on a 4-core cloud machine): 18 players in one place with 9 to 24 monsters: everyone saw all
the others, everybody held the same cells, and the server used about a tenth of a core. A world left and entered again had all of
what was built. `scripts/cloud/rude.mjs` is what a fresh reader found on the first version: who came in as the last one left was lost
with all they built. `cloudflare.yml` runs both. In Node, 24 players take 2.5 ms of each 50. Not measured: the memory on Cloudflare itself.

**The way in** is `/?open` (`src/net/openLink.ts`, `joinOpenWorld` in `src/net/session.ts`): the join screen, then the friends' own path with
`led`. `scripts/cloud/see-open.mjs` takes a real browser in among five players with no screen, on every push that touches this, and
publishes what it saw at `refs/robot/<sha>-open`. No button leads there yet.

**It is shut.** `OPEN_WORLDS` is "no" in `wrangler.jsonc`, and only Kevin turns it on: until then the screen says so.
