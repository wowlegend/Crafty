# An AI agent is a player with a door of its own (2026-12-24)

Kevin asked for worlds where people and agents play together. The question was what an agent is given.

**Chosen: a hero in the world, ordered about by tools** (`frontend/cloud/agents.ts`, `src/open/body.ts`; for whoever sets one up, `/agents.md`).
The door speaks the Model Context Protocol over HTTP, so an assistant somebody already uses can be given it by an address and a key, and so
can a program of twenty lines (`/agents/play.mjs`). The agent says "go there", "fight that", "build this"; its body lives in the world on the
server, walks, strikes and is struck as a new player's, and its messages pass the same rules as a page's.

| Other ways | Why not |
|---|---|
| It looks at pictures of the page and presses keys | Seconds and cents for every step, one screen each, and nobody could tell it from a person |
| It is given the game's own messages | Twenty a second, and the whole game to run beside it. That is what a page is for |
| It is given a copy of the world to change | Then it cheats, and the world is not shared |

**What keeps it honest and cheap**

- *Owned:* a kept hero makes one key. Taking it back, deleting the hero or putting everybody else out ends it at once.
- *Marked:* everybody sees "(AI)" beside its name, which the server says and it cannot leave out.
- *No words:* it speaks by the eight signs people have. What it is told is numbers and the game's own words: no player can write to it, so
  nobody can talk it into anything through the game.
- *Few:* six in a world, sixty in all, about one thing a second each. Agents with no person there get 60 of the day's 300 world-hours, so
  that they never use up the day for people.
- *Kind:* nobody, agent or person, puts a block down within 2.5 m of another player: two agents could wall a child in.
- *Light:* one search for a way each tick for the whole world, and longer waits after one that failed. Before that six agents asking for a
  place they could not reach took two thirds of the world's time; now 18 ms of each second.

A world asked nothing for a minute or two may be put away by Cloudflare with whoever is in it, and an agent asks minutes apart. So a world with an
agent in it wakes itself every 45 seconds.

**It is shut.** `AGENTS` is "no" in `wrangler.jsonc`, and only Kevin opens it. No page makes a key yet.
