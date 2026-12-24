# A hero is kept with a passkey, and nobody is asked who they are (2026-12-24)

People will want their hero on another device. Many who play are children, so the first question was how little to know.

**Chosen: a passkey, kept on Cloudflare** (`frontend/cloud/keep.ts`, `hero.ts`, `slip.ts`). Everybody plays first, with nothing to fill in.
Who wants to keep a hero presses one button, and the phone asks for the face, finger or passcode it always asks for; none of that comes to
us. No name, e-mail, password, birthday or age is asked. What is kept: the last save and up to three older ones (from within the last hour, the
last day, and one a player chose against), the passkeys' public halves, and sealed hashes.
Deleting it deletes all of it at once, and what nobody opened for a year and a half goes by itself.

| Way in | Why, or why not |
|---|---|
| **Passkey alone** | Works as the sign-up itself (tried). Checked by `@simplewebauthn/server`; no cryptography of our own |
| Supabase's sign-in | Its passkeys are experimental and need "an existing, confirmed, non-anonymous user" (supabase.com/docs/guides/auth/passkeys, read today): an e-mail or a phone number first. The worlds would still run on Cloudflare |
| Google or Apple | An account elsewhere, which many children do not have or must ask for; who they are comes with it |
| Better Auth and the like | Made for users with an e-mail; we would work round most of it |

**The cases** (`scripts/cloud/keep.mjs`, on Cloudflare's own server software, on every push that touches this):

- *Two children, one tablet:* a passkey each. The tablet shows both by the hero's name.
- *An iPhone first, a laptop with Chrome later:* the laptop shows a square code for the phone to look at, which the browsers do by themselves; or
  a code of eight letters, good once and for ten minutes. Then the laptop makes a passkey of its own.
- *Passkeys that are not carried over, a lost phone:* a long code to write down, which opens the hero until a new one is made. It
  takes the place of a grown-up's e-mail: nothing about a grown-up is kept either.
- *A code read out to a stranger:* a short code opens the hero, but whoever came by it cannot delete it, take a new long code or put anybody
  out, and a passkey made that way can do none of that for a week. The player's own passkey puts everybody else out, in one press.
- *Two devices at once:* the later save does not write over what the other saved since. Nobody is asked which is right. World by world, what only
  one device played on is taken; one that both played on is there twice, the other's in a single copy that is written again and not once more
  each minute. What was deleted is said to be deleted, so that a world that is only missing (it did not fit) is never taken for one.
- *A device with little room:* what does not fit there stays on the server and goes back with every save; and a world is never sent over a newer
  one that could not come in. `src/net/keptHero.test.ts` plays all of this on two devices and a server.
- *A face that changes:* the phone's own matter, and its passcode always works.

**Items cannot be doubled into anything.** A save is the player's own page's, and so can be made up. It buys nothing from anybody: in an open
world nothing changes hands (2026-12-24-worlds-that-lead-themselves.md). The day players may trade, what they trade must live in a ledger on the
server and be earned there, and a hero brought in from outside starts it empty.

**The law on children under 13** (COPPA, as amended; ftc.gov, 16 CFR 312): what a player types freely, an e-mail, or a face kept by us would be
personal information and ask for a parent's consent. A random number that only keeps the game going falls under "support for internal
operations", which asks for a notice that says so, a written limit on how long things are kept, and care for them. So before this opens there is a
page that says in plain words what is kept, why and for how long. This is a reading of the rule, not a lawyer's word.

**A passkey belongs to the address it was made at.** Should the game ever move from crafty.neondrop.gg, the old address must go on
answering `/.well-known/webauthn` with the new one in it, or nobody's passkey opens anything.

**What a stranger can cost.** What is asked of a passkey is sealed and kept by the page itself, and a made-up hero or cookie is seen to be one
by its seal, so neither makes anything here. An address, or a house's worth of them, makes 30 heroes a day and all together 20,000. The seal's
key is drawn by the server the first time and never leaves it. An address is kept only as such a hash, for a day.

**It is shut.** `HEROES_KEPT` is "no" in `wrangler.jsonc`; the screen for it (`src/ui/worlds/KeepHero.tsx`, under the player's worlds) shows itself only
where the server says that heroes are kept.
