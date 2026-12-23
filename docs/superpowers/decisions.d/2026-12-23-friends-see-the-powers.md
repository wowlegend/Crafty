# Friends see each other's powers, and what three co-op faults became

- **The stage is mirrored, not the cast.** The old message named a spell and the friend's page played it again from its own
  rules, so every rune, great spell and Heart needed code on both sides, and most had none. Now `powers/mirror.ts` reads what
  a player's powers put on stage and sends it as rows of small whole numbers, sixteen times a second at most and 150 rows a
  second, the smallest left out first; a friend's page stands the same things up, worth nothing. A new rune is seen with no
  code of its own. An ice or stone wall stands in the same list as the player's own, so it stops the monsters either page runs.
- **The leader's page thinks while nobody looks at it.** A hidden page draws no frame and its timers slow to one a second, so
  the dragon hung in the air. A worker's beat (`net/heartbeat.ts`) steps it (`game/dragonStep.ts`) then.
- **A guard counts in a friendly battle.** A guard raised under a quarter of a second ago turns any blow and leaves its giver
  open for 0.9 s; one held keeps out three quarters of a light blow; a heavy or a spell goes through it, so a held guard is
  no way to win. The leader judges, from the guard and the facing each player's packets carry.
