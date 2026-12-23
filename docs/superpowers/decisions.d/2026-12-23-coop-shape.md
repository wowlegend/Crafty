# 2026-12-23: friends play in one world, by private invite

Asked for on 2026-12-23: "Can you put a multiplayer mode so that your friends can join you and play together?"

**Shape.** The browser that opens the world is its host. Friends' browsers connect straight to it (WebRTC data channels) after
the host lets each one in. No lobby, no list of worlds, no typed names and no text chat: players may be children, so a
friend is a colour and a name picked from two word lists, and they talk with emotes and pings.

**Who decides what.** The host leads what the world has one of: the clock, terrain edits' order, the siege, missions, bosses.
Each player keeps their own character and save. Mobs are run by the host near the host, and by a friend's own browser when
that friend is off on their own: a browser holds the ground only round its own player, so a host could not walk a mob
round a friend 200 m away, and a fight with no round trip feels better anyway.

**Why not a relay server for everything.** Every message would go over TCP through a middle machine: more delay, a stall on each
lost packet, and a quota spent on every step. A relay stays the fallback for the pairs of networks that cannot connect
directly.

`net/role.js`, `net/players.js` and `net/shared.js` land first, so code written from today works with more than one player;
`.claude/rules/coop.md` is the list to follow.
