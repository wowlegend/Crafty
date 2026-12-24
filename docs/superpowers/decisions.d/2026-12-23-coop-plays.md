# 2026-12-23: friends in one world

The whole path stands: open a world, send the code, a friend knocks, the host lets them in, both walk, dig, build, open
chests, fight the same monsters and keep the same night. It began behind `?coop`. "Play with friends" is on the title and in the pause panel; its code is fetched when it
is first pressed, or by an invite's link.

**A monster is run by one browser,** the host's near the host, else the nearest friend's (`net/mobSync.js`), and the others
draw it. The siege too: the host plans it and orders each marcher, and whoever is beside a marcher walks it.

**Digging shows at once and is ordered by the host** (`net/worldSync.js`). What the host refuses is put back as it was.

**The introduction is a Vercel function** (`api/coop.js`) over the runtime cache: a code, a knock, an answer, all gone in
ten minutes. Nothing of the game passes through it. Two networks that cannot connect directly need a relay, which is not
set up: the friend is told to try Wi-Fi.

**A guest's save** is their own character over their own world. The host's world is never written on a guest's machine.

**The dragon is one dragon.** The host's browser flies it at whoever is nearest and says what it winds up; each browser
judges the strike against its own player where they truly stand, so a dodge in time on your screen is in time. Everyone in
the world is paid for the kill.

**A friend's squad and spells are drawn here and do nothing here:** what they hit is told by the friend's own browser.

**A player's story (`questSpine`) is their own,** as their quests are; a mission's stage is the world's.

`coop.yml` plays it with two real browsers, on a GPU with pictures (`git fetch origin refs/coop/<sha>`) and over a slow,
lossy link.

**A slow link gets the newest state, never a queue of old ones.** The two pipes of a link share one queue. With 32 KB of
positions allowed to wait in it, a link that lost one packet in twenty ran five seconds behind, and a friend's asking for
a battle did not arrive in fifteen. Now a state is skipped while the last one has not left (`WAITING` in net/link.js).

**Some pairs of networks cannot meet without a relay.** The live check (`coop-live.mjs`) plays the live site from two
machines on two networks: two Macs linked straight and saw each other in one world, and so did a Mac and a Linux one; two
Windows ones, and Linux ones on a strict network, could not. Most homes can, some phones and offices cannot, and those friends are told that their networks would
not connect. They get a relay (Cloudflare's) once `TURN_KEY_ID` and
`TURN_KEY_API_TOKEN` are set in Vercel: when the straight link has failed, the friend knocks again with the relay, and the
host, who let them in once, is not asked again. `scripts/dev/coop-relay.mjs` says whether it works.

**The relay stays inside the free 1,000 GB a month by counting loans, not bytes.** Reading the bytes needs a third key.
Cloudflare stops counting when a loan runs out, so a loan of three hours and thirty loans a day bound a month at about
600 GB for a pair that sends all the game can send; most send a sixth of that. A visit by the relay ends after three
hours, and the friend can come straight back. The bound is on the game: somebody who wrote their own program to push
other traffic through a loan could go past it, for three hours at a time.

**One address has three of the day's loans** (2026-12-24). One script could open a world, knock at it itself and take all thirty
in minutes; asked for in one moment they were not even counted. Whoever comes back within an hour and a half has the loan they
had, uncounted, so a phone that sleeps costs nothing. Counts are lists of marks in the same store, under a salted hash and never
the address. Bytes are still not counted: Cloudflare lets one client send at 50 to 100 Mbit/s, so a program of somebody's own
could pass some 100 GB in one loan. Before the keys are set, either accept that or read the month's use with a third key.

**A silent friend is gone only when their browser is.** A slow computer building the world says nothing for longer than the
12 seconds after which a link was closed. The browser answers for a busy page, so while it does the friend has a minute.
