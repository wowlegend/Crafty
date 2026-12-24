# Why the powers are as they are (2026-12-23)

What they are, `frontend/src/powers/` says itself: the three rules in `states.ts`, the runes in `runes.ts`, what each level gives in `book.ts`. Why:

- **No cooldown.** Mana holds a player back, and only steel feeds it (a swing that lands, a break that bursts something). A cooldown makes a child wait; a spell that paid
  for itself would be the whole game. For the same reason a break puts out the blade's light.
- **No tree, no points, nothing to buy.** A level offers three runes and the player takes one. A tree hides from its root what you will become, and points can be wasted.
- **A rune changes what a deed does, never only a number.** The five families are held about as strong as each other; move a rune by what it does before by what it hurts, and measure it:
  `node scripts/play/playtest.mjs duel --family <f> --as-night 8`.
- **Fire on ice bursts it.** Once it melted it, which spoiled a friend's work.
- **Tried and dropped:** mixing two elements by hand, which is too many presses for a thumb.
- **No power is gold.** Gold means mended.
