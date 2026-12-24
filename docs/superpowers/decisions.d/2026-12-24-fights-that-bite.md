# Fights that bite

A stranger who played eight hours said "I'm a god every ten seconds": every spell set off and one heavy ended anything with a name, a shrine was 45
seconds of waiting, and nobody drank a potion. What changed, and why it is so. How each thing works stands at the top of its file.

**A great one is in ten plates** (`frontend/src/game/greatOnes.ts`): a cave's giant, the Silt Warden, the Gloam, the kneeling knight, a shrine's
keeper, the Shadow Dragon. One moment of blows, two seconds long, breaks one plate at most; what is over rings on the next and goes into its balance, which is
the line under its bar. An invisible cap was the other choice, and a lie: here the plate cracks where the player can see and hear it, and
the strength that was over is not lost, it brings the great one to its knee sooner. Nothing else holds one: a frozen or stunned boss was half of why they never
struck. It is as long as so many light blows of whoever is there when it wakes, and costs so much of the frailest one's health
(`frontend/src/night/might.ts` `madeFor`), so no number has to be set again when swords get better.

**One that has beaten the same player more than once is an eighth gentler each time**, down to a little over half, and says nothing of it but one
line on the screen after a fall. The count goes when they win.

**A shrine is three waves and its keeper.** Nobody watches a bar: the next comes when the last is down. When the keeper falls the light takes
whoever is left, or one that is stuck behind a rock would have kept the shrine dark for good. Its chest is not there until it is lit, and
opens from 4.5 m, up or down: it stood on the shrine's steps, where the old reach never met it.

**Flasks, not potions.** Three, filled at any fire that burns, 45% of the health each and under a second of slow walking to drink, on Z, the right
stick and a button by the thumb. In a siege the fire fills one every 25 s, so that standing at the Hearth is not a cure. A potion found is a fourth flask,
worth 30%.

**The Heart fills from a spring.** What the elements do to each other in a crowd paid for a whole Heart in one burst. It now pays out of
30 that well up again at 2.2 a second. Kills pay what they did.

**Four new answers** (`frontend/src/game/traits.ts`), one more each night from the second: a shield that eats spells, a leap at whoever holds a blow
back, a plate that is only open after its own blow, a mender. They are rows on kinds there are, because a new body for each would have been a week and a
download. From level 5 one wild one in fourteen is marked: quick, thorned, splitting or storm, by its ring and its name; it pays four times the
experience and eight times the coins.

**With nobody home at night** the fire's own raiders go for it unseen, as many as the plan sends there, less what the walls round it and the beasts beside it
hold off, and the player is told at each quarter. They stand at the fire when somebody comes back. Before, all of them followed the player over the
hills, and the fire was safest left alone.

## Before and after

`scripts/play/playtest.mjs`, medians; level 7 with an iron sword (the shrine: level 6). `lowest` is the least health they had.

| | before | after |
|---|---|---|
| best burst (every spell, then a heavy, Glass Fang) | 37 light blows at once; 84% of the Warden | one plate: 5 to 7% of a great one at once |
| cave giant, a steady player | won in 5 s, never touched | 40 s, down to 89 and 73% |
| cave giant, a new player | 4 s, never touched | 40 s, down to 6 and 23% |
| Silt Warden, steady / new | 4 s, never touched | 77 s, down to 28% / 81 s, 12% |
| the Gloam, steady / new | 6 s, down to 96% | 77 s, down to 29% / fell at 49 s, a third of the way |
| a shrine, steady / new | 46 s, 38 of them empty, down to 93% | 42 s, down to 31% / 48 s, 49% |
| Shadow Dragon, steady | not measured | won in 200 s with three flasks, down to 6% |
| Shadow Dragon, new | won in 64 s, once in one | fell at 165 s with 31% of it left |
| a roaming pack of three, level 5, only standing there | not measured | a third of all health in 6 s |

One to three runs each, so a row is a size and not a decimal. After its row was measured the cave giant was given an eighth more health, and the Gloam an eighth
less harm. Nights were not measured again. The bot drinks as a person does (`_bot.js` `drinkAt`), and knows no trick of any of them.
