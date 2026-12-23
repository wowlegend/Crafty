# The Ember Rift: an endless arena in the sky

**What.** An island of black rock hangs over the valley near the Hearth. A beam of light carries players up. Touching the
burning heart begins a run: waves without end, a giant every fifth, and after each wave one of three powers, for that run
only. Fifteen powers stack, and four golden ones join two into one. Falling is never a death: it ends the run, with everything
already won in the bag.

**Why it is in the sky.** It takes no land, so it moves no other place in a world already begun and buries nothing a player
built. Its rock is real voxels (`missions/rift/site.ts`), so monsters, spells and friends' browsers need nothing special. A
monster thrown over the edge is a kill.

**Why each wave pays as it falls.** There is nothing to lose by stepping into the beam, falling, or closing the page on a
phone. Coins there are fewer a kill (0.4) because they come by the dozen; they come from play only.

**Its look.** Natural stone and moss with gold run into every crack, and the gold burns brighter as the waves climb: gold light is
only where there is magic. Danger there is red-orange (the ground about to split), so it stands out from the gold.

**With friends.** The leader keeps the waves; everyone in the ring picks their own powers, and the next wave waits for them at
most half a minute. A wave is bigger for each friend in it. Whoever falls can ride up again while the others fight on.

**How hard.** `node scripts/play/playtest.mjs rift --level 3 --skill new,steady` plays whole runs. A level 2
to 5 bot falls between waves 11 and 16, three to five minutes in.
