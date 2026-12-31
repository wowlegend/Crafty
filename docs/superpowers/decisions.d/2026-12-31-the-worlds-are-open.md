# The open worlds are open (31 Dec 2026)

The owner said so on 31 December. Whoever presses "Play with everyone" on crafty.neondrop.gg comes into a world that the server leads, with up to 23 others.
`HEROES_KEPT` and `KEEPER` in `wrangler.jsonc` stay as they were: each waits for a word of its own. `AGENTS` is "yes" by the owner's word of the same day
(`2026-12-31-an-agent-is-known-by-its-owner.md`).

- **What bounds the cost:** `frontend/cloud/budget.ts` shuts the worlds for the rest of the day when they have used their purse; whoever is there plays on alone.
- **Two rules at Cloudflare** stop a flood before it starts the server (`frontend/scripts/cloud/flood-rules.mjs`, set the same day): one address asks 300 times in
  ten seconds at most, and a path that does not exist is refused. **A new file at the top of `public/` is refused too** until the rule names it: put it in a folder.
- **To shut them at once:** the Worker's variable `OPEN_WORLDS` to `no` at Cloudflare, which counts from that second, and the same word in `wrangler.jsonc`,
  or the next build opens them again. What was built there is kept.
