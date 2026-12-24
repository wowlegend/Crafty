# Light that is safe to look at

Light that comes and goes more than three times a second, over a good part of the view, can set off a photosensitive fit, and children play this.

- **The limit:** no second holds more than three flashes, the player's own and everybody else's together. What lights up within 70 ms of a flash is
  that flash.
- **Where it is held:** `game/flashes.ts`, one ledger that all big light asks (`mayLight`). The least comes first to go: a glint (a body that whitens,
  a hand that throws, a far storm), others' doing, the player's own blows and parries, their spells, the great moments (a perfect parry is one).
  Glints and others together never hold more than two of a second's three, and one while the player strikes, so the player's own next blow is lit;
  blows leave one for a spell; while the player casts beside others, they have two and the others one. What is small in the view asks nobody
  (`mayLightHere`, `mayFlash` in `net/gentle.ts`), so a far fight dims nothing here.
- **What is refused still happens, without its light:** a burst throws its sparks and its ring, a bolt is drawn faint, a body bends but does not
  whiten. A great swell waits a moment and comes. A friend's blow is heard and sparks. **The player is always told where a wound came from**, by a
  red mark at that edge too small to be a flash; the glow round it comes where there is room.
- **What lasts swells slowly instead:** a bolt is one stroke that fades, arcs on a body swell and sink in turn, lightning in the weather has no
  second stroke, the giant's bolts and the dragon's rain of fire fall two at a time in the same span, a fence of flame sways and does not jump,
  threads of storm light writhe in a stream or on a blade, a lamp raised by quick blows stands. The storm rune strikes every
  450 ms, not 300, and half as hard again. Lint finds light drawn at random or swinging faster than three a second.
- **What another's page says of a body** (`net/play.ts`, `net/holdSync.ts`): there or gone 600 ms apart, a cast or a swing 330, what a monster holds
  500. The last word always comes, each state on its own, and one that waited changes nothing that has changed here since. A level over a head only rises, three at most in 30 s, since a page could count or signal with it.
- **Hiding** (a world open to strangers) goes both ways, at the server (`net/play.ts`): whoever is hidden is sent nothing more of the one who hid
  them, as if they had gone, and to the page that hides they take no light. Let go, they are shown again after five seconds at the soonest.

Given up: in a chain of bursts only every third or so is bright, and a friend's fight beside your own is dimmer than it was. A thrown spell
lights the land at once only where nothing else has just lit up, and else as it flies. Not held here: small fires, which flicker as fires do.

**Lanterns** that others put up and take away are there or gone at once on every page, for a hand to build on or to take: held back out of the
record they were lost or paid twice. What waits is their light, which changes once a second on a page, all of them together and wherever they
stand, and ends as they were left (`net/worldSync.ts` RELIT_MS, `lanternsWait` in the store), with friends too. Their light is three things:
the lamp out of the pool (`render/LanternLights.tsx`), the shine on the rock in the chunk's mesh, and the lantern's own pane, which at night is
past the bloom and close by fills the view (`world/lanternCells.ts`). A pane goes with its block, and one that is put back is dark till its
turn. The open worlds had a limit for each square of land instead, which is one more flash for each square in the view, and held the block back.
Given up: a friend's lantern may light up to a second after they set it.
