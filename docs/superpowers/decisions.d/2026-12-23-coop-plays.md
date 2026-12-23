# 2026-12-23: two friends in one world, behind `?coop`

The whole path stands: open a world, send the code, a friend knocks, the host lets them in, both walk, dig, build, open
chests, fight the same monsters and keep the same night. It is behind `?coop` (`net/coopFlag.js`) until friends have
played an evening over home networks; then the flag and that file go.

**A monster is run by one browser,** the host's near the host, else the nearest friend's (`net/mobSync.js`), and the others
draw it. The siege too: the host plans it and orders each marcher, and whoever is beside a marcher walks it.

**Digging shows at once and is ordered by the host** (`net/worldSync.js`). What the host refuses is put back as it was.

**The introduction is a Vercel function** (`api/coop.js`) over the runtime cache: a code, a knock, an answer, all gone in
ten minutes. Nothing of the game passes through it. Two networks that cannot connect directly need a relay, which is not
set up: the friend is told to try Wi-Fi.

**A guest's save** is their own character over their own world. The host's world is never written on a guest's machine.

**Not shared yet:** the dragon (only the host can wake it), friends' spells in flight, squads.

`coop.yml` plays it with two real browsers, on a GPU with pictures (`git fetch origin refs/coop/<sha>`) and over a slow,
lossy link.
