# 2026-12-23: a friend fights as it fought against you; the dragon's fire and dives are read true

- **A bound creature's blow, pace and time between blows come from its kind** (`natureOf` in `game/squadAI.ts`). Every one had struck for 0.6 of
  the player's light blow every 1.5 s at 4.2 m/s. Now a husk strikes for 0.55 every 1.4 s; a moss brute for 1.09 every 2 s, at 3.4 m/s,
  and anything lighter than a brute reels from it for 550 ms; a skitterling for 0.33 every 1.1 s at 5.9 m/s; a duskhound for 0.63 at 5.3 m/s. It is read
  from the kind and not from the body, because a siege makes its marchers stronger for that night only. Far behind, they run.
- **Wild creatures leave something** (`creatureLoot` in `data/lootTables.ts`), more the bigger the fight was. They had left nothing.
- **The dragon's breath burns seven times, as drawn, for 0.2 of its blow each.** Three of the seven were lost to the rule that one attacker
  hurts twice a second, so the whole breath took 1.2 blows and takes 1.4 now; leaving it early saves more than it did.
- **A dive and a charge are due when they touch you, not when they reach your middle** (`windupMsFor`). The blow came 110 to 160 ms before the
  moment its warning, the perfect dodge and the parry were timed by, so half the dodge's window was after it. The head's glow and the body's pose
  run over the tell's real length (`tellMs`): from close by they had begun a quarter in, from far off nearly half a second late. A glint on its
  head shows 420 ms before each blow that can be turned.
