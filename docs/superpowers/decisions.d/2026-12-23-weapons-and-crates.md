# Weapons that fight differently, crates, and Everfrost

2026-12-23. Asked for by the player who plays it: more swords, a crate bought with coins that spins, a mythic sword that
freezes everything, and two of a kind forged into a giant.

- **Six ways to fight, not sixteen skins** (`src/game/weapons.ts`). Sword, knives, spear, axe, great sword and hammer each
  have their own reach, arc, pace and held blow: a flurry, a line through everything, a thrown axe that comes back, a full
  spin, a quake. A weapon's rarity sets its numbers and its own art sets what it adds to that.
- **A blow lands when the weapon does.** Heavy styles land after the arm has come down (`landMs`), so dodging out of a
  hammer swing loses it. A monster is thrown over several frames (`mobSlide.js`), small ones farther, and never through a
  wall.
- **Coins come only from play.** A kill pays about a ninth of its XP, animals pay nothing, and there is no way to pay
  money. The crate (45 coins) prints its odds and how many crates until a rare, a legendary and a mythic are certain
  (5, 16, 45). The reel is slow for the first three crates and quick after.
- **A copy is never waste.** Two forge a giant: longer reach, a heavier swing, about 12 % more damage a second; two mythics
  70 % and a freeze twice as wide. A copy of a giant tempers it, five times. Spare copies sell at the merchant. The Forge
  asks before it uses up the one in hand.
- **Everfrost** gathers cold from blows that land, or slowly by itself. Its held swing then freezes everything in 14 m
  (the giant 28 m), and a hit on ice breaks it and what stands beside it. A captain or a boss loses a share of its health
  instead of dying.
- The weapon on screen is `src/render/models/arm-<name>.glb` when that file exists and the old sword until then.

`node scripts/play/film.mjs --weapon "Reaver" --do heavy --group zombie+zombie` films any swing in a contact sheet in
about fifteen seconds.

**Room at boot.** The weapons' own code took boot past its size ceiling. The ceiling stayed. What went: the old procedural
music, which had been playing silently under the recorded tracks (four oscillators and a timer forty times a second), and
the synth voices and the rain, which now load right behind the first frame instead of with it.
