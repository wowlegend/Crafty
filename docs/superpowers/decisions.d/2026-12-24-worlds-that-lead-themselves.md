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
- **What is built is protected** (`src/open/rules.ts`): nobody else digs or builds within 3 m of it, or in the village; 6,000
  cells a player, 60,000 a world. A hole in the wild closes after three days. A crowded world lets go of what those built who
  have not been back for thirty.
- **No words of their own.** Emotes, pings, and names from the game's lists. There is no text to moderate.
- **How many.** 24 seats. The hall fills a world to 18 and then wakes the next; the rest are for who comes back. At most 6 are agents.
- **What is kept:** for a player a number, a random key their browser made, where they stood and when; the cells and chests; the
  clock. No address, no name of their own. Saved every ten seconds and when the last one leaves.

**The bill** (`cloud/budget.ts`; Cloudflare's prices as read today, past what the paid plan holds). A world awake for an hour is
half a cent. A player who plays for an hour is a thirtieth of a cent. All worlds together stop at 300 hours or 300 million words a day, under four
dollars, and then say goodbye; whoever comes plays alone. A quiet month stays inside the plan: it holds 868 world-hours.
Cloudflare's own spending limit is for a whole account, not one Worker, and stops them all; it also takes effect late
(developers.cloudflare.com/billing/manage/spend-management). So the end of the bill is ours, and theirs is an e-mail at most.

**Tried** (2026-12-24, Cloudflare's own server software on a 4-core cloud machine): 18 players in one place with 13 to 20 monsters: everyone saw all
the others, everybody held the same cells, and the server used about a tenth of a core. A world left and entered again had all of what was
built. With a day's budget of 400 words the worlds shut and the next at the door was told no. In Node, 24 players take 2.5 ms of each 50.

**It is shut.** `OPEN_WORLDS` is "no" in `wrangler.jsonc`, and only Kevin turns it on. No page joins one yet.
