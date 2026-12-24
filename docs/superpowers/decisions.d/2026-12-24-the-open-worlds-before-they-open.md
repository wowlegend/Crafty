# The open worlds before they open (2026-12-24)

Two readers who had not written them found 30 faults in the open worlds; seven would have hurt somebody. What they changed for good:

- **The bill ends in dollars.** `cloud/budget.ts` had limits on hours, words and rows written, and none on rows read, on kept heroes, or on
  friends' doors. Now everything that wakes an object is priced from Cloudflare's own list and taken out of a purse: 5 dollars a day for the
  worlds, 1.50 for kept heroes, 1 for friends' private worlds, 0.50 for the agents' door, and 60 a month for all of it. The paid plan's own
  share is not subtracted, so the real bill is lower. A server takes a small share of a purse at once and what it forgets counts as spent.
  `tests/cloud/bill.test.js` attacks every door from hundreds of addresses and counts the cost a second time by itself. A world tells what it
  used once a minute, so up to four cents may come on top.
- **What no code here can end** is a request to the worker itself: 30 cents a million, billed before a line of ours runs. A rate rule or a
  spending limit in Cloudflare can, and both are Kevin's: the limit stops every Worker of the account, not only this one.
- **When a purse is empty** the open worlds say they are closed for today and the player goes on in their own; a hero is saved in the browser
  and goes to the server the next day; deleting a hero and signing out always work.
- **One address has a part of the day** (20 cents), eight seats in a world and sixteen in all, and may bring twelve new players a day into a
  world. A school with one address meets that limit first.
- **A player comes back to the world they built in:** the page remembers its name and asks for it.
- **Who keeps the site** can put somebody out at once: signed in as the hero whose number stands in `KEEPER` (wrangler.jsonc; the number is in
  Worlds, More), a report of theirs is enough, and what that player built goes too.
- **A flash is a danger, not only an effect.** Light that comes and goes more than three times a second can set off a fit. Others' powers are
  held to that on every page (`net/gentle.ts`), and so is the player's own chain of blows (`store/feel.ts`).
