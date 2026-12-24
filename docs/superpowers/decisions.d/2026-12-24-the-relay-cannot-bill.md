# 2026-12-24: the relay for friends is the site's own server, because that one cannot send a bill

When two friends' networks let no straight link through, both open a WebSocket to `/api/relay` and it passes on what they say
(`frontend/api/_coop/relay.js`, `frontend/src/net/relay.ts`). It needs no key and no other service.

**Why not Cloudflare's TURN, which was built first and waited for its keys.** Its docs, read 2026-12-24: 1,000 GB a month free
and $0.05 a GB after, with no way to set a ceiling; the limits (some 50 to 100 Mbit/s before packets are dropped) are for each
allocation, and one credential opens many; a credential lives at least a minute, and one revoked can go on for a while; and what
was used is read afterwards, with a token of its own. So a loan can be made short and be watched, and the worst case is still
whatever somebody can push in the time between: no figure we could promise. Here every byte passes through our own code and is
counted before it goes on.

**What bounds it.** The day has 40 shares (`SHARES_A_DAY`, api/_coop/rooms.js). One is a pair's for 4.75 minutes or 4 MB, in and
out both counted, whichever ends first; they take the next as they go. What is counted is what the
socket carries, pings and broken-off words too, and a socket that stands in no pair is cut off after 4 KB. A share that cannot be counted is not given. All of a day's are 160
MB and 3.2 hours, and a month of such days is 5 GB and about 200 GB-hours, where the free plan has 10 GB of origin transfer
and 360 GB-hours of memory (vercel.com/docs/plans/hobby). The free plan has no billing: past its limits a site is paused. That is the harm to
fear here, and why it stops at half.

**What is left open.** A program of somebody's own can open a world, knock at it and use up a day's relay for everybody: they are
told, and it is back the next day. Each share is a key of its own in the runtime cache, taken as a friend takes a place at the door,
because one list lost its whole count to one failed read. Two servers that take the same place at the same moment can still give it
twice. And somebody who only wants the site down can wear out the free plan through any page or function of it, `/api/coop` or the
game's own files, as before: the relay adds no bill and no easier way, it does not take that one away.
If friends ever need more than three hours a day, a Durable Object that counts exactly is
the next step, not a bigger number here.

**A server lives five minutes** on this plan, so the link outlives its socket: every word is numbered and kept until the other
side has said that it came. Before the time is up both open the next socket and move over while the old one still carries. The
same thing carries a phone from Wi-Fi to its mobile network. Two who land in different servers are told to try again, and do, until one has both.

**A busy page is not a dead one.** The server pings both browsers, which answer even while the page builds its world, and tells
each that it is there: only who hears nothing from the server dials again. Told by the friend's own words, two slow machines lost
each other while the world loaded, the first time two browsers played it on the live site.

**It costs half the states.** By the relay each side says where it is ten times a second, not twenty; a friend is drawn a little further behind.

**The host is not asked twice,** as before, and now nothing is knocked again: both sides know the knock that was let in, and both
go to the relay by themselves when the straight link has not opened.

On the live site (2026-12-24) two meet in 1.5 to 5 seconds, the longer when nobody used the relay for a while and the first try lands
them in two servers. A word takes about 85 ms there and back from the west of the United States, and six minutes over a change of
server lost none of 3,585.

`scripts/dev/coop-relay.mjs` says whether it works on the live site, and `coop.yml` plays two browsers through it alone.
