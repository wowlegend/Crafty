# Save my hero: a passkey and nothing else (2026-12-24)

Built and shut (`HEROES_KEPT` in `wrangler.jsonc`). Many who play are children, so the first question was how little to know: no name, e-mail, password, birthday or age is asked. What is kept, and
for how long, is told in `frontend/public/privacy.html`, which has to stay true to `frontend/cloud/hero.ts`.

- **Why no sign-in service:** Supabase wants an e-mail or a phone number before a passkey; Google and Apple want an account that many children do not have, and say who they are; the ready-made libraries are built round an e-mail.
- **Why a long code to write down:** for a lost phone it takes the place of a grown-up's e-mail. A short code, which a child may read out to a stranger, opens the hero and for a week can delete nothing and put nobody out.
- **Two devices at once:** nobody is asked which save is right. A world played on in both is there twice.
- **A save can be made up,** since the player's own page makes it. It buys nothing, because in an open world nothing changes hands. The day players may trade, what they trade lives in a ledger on the server, and a hero from outside starts it empty.
- **Children under 13 (COPPA, 16 CFR 312):** typed words, an e-mail or a face would be personal information and need a parent's consent; a random number that only keeps the game going does not, with a notice and a limit on how long. A reading of the rule, not a lawyer's word.
- **A passkey belongs to the address it was made at.** Should the game ever leave crafty.neondrop.gg, the old address must go on answering `/.well-known/webauthn` with the new one in it, or nobody's passkey opens anything.
