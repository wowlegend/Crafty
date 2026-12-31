# Wonders in weapons, and crates broken open by hand (31 Dec 2026)

**What was wrong.** A weapon was a number and a look. Whoever had Everfrost had nothing left to find, a second one was a spare for eight coins, and a boss, a cave or a
chest paid in things one had already. And the best moment of a crate was watched, not done.

**A wonder is a thing a weapon does,** never a number (`game/wonders.ts`, `powers/wonders.ts`): its last blow calls a star down, a heavy one sends out a wave, whoever it
fells grows blades. There are 21. A weapon holds one to three of them by its rarity. One is found on a weapon and stays with it; the same one found again
makes it greater, up to three times, wherever it is; and once found it is known for good, and Mara puts it in any weapon for coins.

- **Each place gives its own,** so that somebody who wants the chains goes into a cave, and somebody who wants the wave goes to the sea. What a player has not seen
  comes before what they have; a boss always gives; one that only grows is there every third time (`powers/finds.ts`).
- **No wonder is a copy of a rune.** Runes are what the hero does, by a choice at each level; wonders are what the thing in their hand does, by luck and by going
  places. Both answer the same moments (`powers/runes/kit.ts` Deed), so they meet.
- **Friends see them** (`powers/mirror.ts`), and one made small by a guest is small on the leader's page too.

**A crate in the world is broken open by blows** (`night/crateBreak.ts`). A common or uncommon one gives at the second, a rare one at the third, a legendary one at the
fourth, a mythic one at the fifth: every blow it stands says that something better is in it. What it holds is rolled and in the bag at the first blow, by the odds that the
page of crates shows, so nothing is lost by walking off and nobody can strike until it is good. It is not picked up by walking over it any more, does not open while
somebody is after the player, and goes in the bag when they leave it behind. The bag's own are laid out before the player, up to ten.

**The wheel stays** beside it on the page of crates, since it was asked for, until it is plain which of the two players love more.

**Saved:** `progression.wonders`, optional; a save without it has none. Whoever had beaten the dragon or the giant before there were wonders is given theirs once.
