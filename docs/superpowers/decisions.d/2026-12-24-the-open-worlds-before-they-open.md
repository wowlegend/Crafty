# The open worlds before they open (2026-12-24)

Two readers who had not written them found 30 faults in the open worlds; seven would have hurt somebody. Two more read what mended those and
found 19, and the two after them 17. What they changed for good:

- **The bill ends in dollars.** `cloud/budget.ts` had limits on hours, words and rows written, and none on rows read, on kept heroes, or on
  friends' doors. Now everything that wakes an object is priced from Cloudflare's own list and taken out of a purse: 4.50 dollars a day for
  people in the worlds, 1.50 for kept heroes, 1 for friends' private worlds, 1 for AI agents, and 50 a month for all of it. Kept heroes also have
  fifty gigabytes between them, ten dollars a month. The paid plan's own share is not subtracted, so the real bill is lower. A server takes a
  small share of a purse at once and what it forgets counts as spent. `tests/cloud/bill.test.js` attacks every door from hundreds of addresses
  and counts the cost a second time by itself. A world tells what it used once a minute, so up to four cents a day may come on top; one that
  the hall has not heard for ten minutes closes.
- **Nothing is paid for before it makes sense.** Made-up codes, keys and passkeys are turned away by arithmetic, which costs no purse
  anything: else eight empty requests a second would close saving for everybody.
- **What no code here can end** is a request to the worker itself: 30 cents a million, billed before a line of ours runs. A rate rule or a
  spending limit in Cloudflare can, and both are Kevin's: the limit stops every Worker of the account, not only this one.
- **A goodbye is not an end.** A server that closes a socket goes on hearing it until the other end hangs up. Such a line is counted, and cut
  off by ending the whole object (`ctx.abort`), which is the only way there is. The count is kept with the socket, for an object that nobody is in
  is put away after ten seconds with all it remembers: each time a held line wakes it counts for fifty words, and it is cut after ten. When its
  household has had its part, or the day is spent, it is cut at its next word if nobody else is there. While others play the world is awake anyway,
  so a held line may say twenty thousand words before it is cut. Then the others are told to come again (the relay's own code, 4001), with their
  places kept, and their pages do so by themselves; whoever held the line is out for the day. So one household can do this once a day to each
  world it holds a line in, and it may ask for eight worlds by name in a day: nothing here can end a line without it.
- **Agents pay for themselves:** what they do in a world, and the world while no person is in it, comes out of their purse, each key a
  twentieth of it, and one home makes five keys a day. When it is empty the agents go and people play on.
- **When a purse is empty** the open worlds say they are closed for today and the player goes on in their own; a hero is saved in the browser
  and goes to the server the next day; deleting a hero and signing out always work.
- **One household has a part of every purse** (20 cents of the worlds'), eight seats in a world and sixteen in all, thirty shares of the relay,
  and may bring twelve new players a day into a world. It is one IPv4 address, or of IPv6 a /56 for seats and those twelve, and the /48 round it
  for everything else: money, the relay, reports, new heroes, agents' keys, the ground there is to build on. Some homes are given a whole /48 and
  would count as 256 of them. Phones of strangers may share one too, so it has 64 seats in all and 48 new players a day in a world. A school
  meets these limits first. Many households together can still use a day up: that is what the day is for.
- **A browser has two names,** one for friends' doors and one for the open worlds. The first is told to the friend who hosts, and with the
  second anybody would be that player there.
- **A player comes back to the world they built in:** the page remembers its name and asks for it. Who is new and refused, because too many came from
  their net that day, asks for another world, three times.
- **Who keeps the site** can put somebody out at once: signed in as the hero whose number stands in `KEEPER` (wrangler.jsonc; the number is in
  Worlds, More), a report of theirs is enough, and what that player built goes too.
- **A flash is a danger, not only an effect.** Light that comes and goes more than three times a second can set off a fit. Others' powers are
  held to that on every page (`net/gentle.ts`), and so is the player's own chain of blows (`store/feel.ts`).
