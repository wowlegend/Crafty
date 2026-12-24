# The relay for friends is our own server, because it cannot send a bill

When two friends' networks let no straight link through, both open a WebSocket and our server passes on what they say: `api/_coop/relay.js` on
Vercel, `cloud/pair.ts` on Cloudflare. Those files and `rooms.js` have the rules and the numbers.

- **Why not Cloudflare's TURN,** which was built first: 1,000 GB a month free, then $0.05 a GB, with no way to set a ceiling. One credential
  opens many allocations, lives at least a minute, and what was used is read only afterwards. So the worst case is whatever somebody can push
  in that time. Here every byte goes through our own code and is counted before it goes on.
- **Accepted on Vercel:** two addresses can use up a day's relay for everybody (an IPv6 home counts as one); a school or a phone company
  shares one address's part; the store is a cache and may forget a share or give it twice. They are told, and it is back the next day.
- **If a day's part is ever too little,** the exact count is the Durable Object (`cloud/pair.ts` Day), not a bigger number in `rooms.js`.
- `scripts/dev/coop-relay.mjs` says whether it works on a live site; `coop.yml` plays two browsers through it alone.
