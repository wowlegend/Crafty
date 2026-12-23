# The powers page: seven runes round one Heart

**Decided.** The spells page and the four talent trees become one page (`src/ui/powers/`). The Heart stands in the middle, a place for a
rune round it for each thing the player does, the elements at the side, and beside them whatever is looked at. A press on a rune in the
list puts it in, a second takes it out: changing them is free, so nothing is confirmed. A new rune is offered as one card of three, and
the card is the button.

**How it joins the game.** The page works out no rule. It is given a `PowersView` and calls `PowersActs` (`roster.ts`); the powers make the
one and take the other. Until they are in the game nothing mounts it: `scripts/visual/powers.html` on the dev server shows it over
a painted day in a second, at every size. Its 47 pictures (`runeGlyphs.ts`), words and sheet load with it and add nothing to the boot.
