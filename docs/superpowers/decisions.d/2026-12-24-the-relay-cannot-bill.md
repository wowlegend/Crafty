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
out both counted, whichever ends first; they take the next as they go. A share that cannot be counted is not given. All of a day's
are 160 MB and 3.2 hours, and a month of such days is 5 GB and about 200 GB-hours, where the free plan has 10 GB of origin transfer
and 360 GB-hours of memory (vercel.com/docs/plans/hobby). The free plan has no billing: past its limits a site is paused. That is the harm to
fear here, and why it stops at half.

**One rule for what is counted** (`api/_coop/relay.js`): at every moment somebody's purse pays for a socket, and only a share fills
a purse. While a pair is carried it is the pair's. Before that, and from the moment it has ended, it is that of the address the
socket came from, which pays for the bytes, 3 KB for the dialling, and the time, 14 KB a second, since a server stays up
for a socket that says nothing. An address has the first 500 KB of that, 35 seconds, without a share; what it used goes on its pair's share as
soon as it is in one, so two friends who had to look for each other pay for it out of the share they take anyway. The server
answers no ping: no browser sends one, and the answers were as many bytes again as were counted. Once the day is used up a new
socket is told so and dropped before it can say a word.

**One address may have 28 shares a day** (`SHARES_EACH`), and each share counts for the address at either end. A pair takes one every 4.4
minutes, so that is two hours, a family's evening; the other twelve are 53 minutes that one stranger's program cannot take from everybody else. The store
holds a hash of the day and the address, never the address. There is no secret to salt it with, as there was when Cloudflare's key was
here: who can read the store could try every address, and that is only the owner.

**Again, no, and used up are three answers.** Each share is a key of its own in the runtime cache, taken as a friend takes a place at
the door, because one list lost its whole count to one failed read. A write that shows late is waited for as long as at the door,
1.55 seconds; one that shows later still is looked for again at the next asking, at the same place, and no other is written meanwhile.
Used up is said only when the store itself has shown every place taken; a store that fails or keeps nothing is `again`, and so
is a knock that could not be looked up. The note that two have met, which lets them into the next server, is written when they
meet and once more before they move, since the store swallows a write that fails.

**What is left open.**
- Two addresses can use up a day's relay for everybody: the first takes 28 shares and the second the rest. An IPv6 home counts as one
  address, but whoever has several, or a phone that is given a new one, is several. They are told, and it is back the next day.
- Many people behind one address, a school or a phone company, share its 28.
- A server that ends forgets what an address owes it, up to those 35 seconds. So a thousand addresses have ten hours of a server between them.
- Once the day is used up a socket still costs its request and an answer of about 200 bytes, and one address may ask every two seconds of
  each server.
- Two servers that take the same place at the same moment can still give it twice, and the store is a cache, which promises to keep
  nothing: a day has as many shares more as it forgets.
- Somebody who only wants the site down can wear out the free plan through any page or function of it, `/api/coop` or the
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
