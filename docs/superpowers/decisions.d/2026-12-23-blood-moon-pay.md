# What a blood moon pays

2026-12-23. The player who asked for it put it this way: "the tougher monsters come out, you have to defeat them in order
for them to drop away more coins and crates." So all of it comes out of a monster the player beat, and none for reaching
the morning.

- **Coins** (`src/game/killCoins.js`). An ordinary early night's kills are worth about one crate (45 coins). A blood moon's
  are worth about three, for 10 to 14 of its monsters and three lords. Each rank names its own share of coins, apart from
  its XP: at the XP's rate a blood moon would have paid four to six crates.
- **A whole crate from each lord**, on the ground, where it waits to be walked over. It is the player's from the moment it
  drops: a save made while it lies there has it in the bag (`cratesOut`), and one left behind banks itself.
- **Who is paid.** The XP's rule (your kill, or a friend's beside you), or any of these monsters you struck yourself. The
  second is new: without it a pet's last blow would take a lord's crate from the player who fought it.
- **The dawn after one** gives its XP and item as ever, no coins, and reads back what the player won. A night spent hiding
  is told kindly where the coins and crates were. An ordinary dawn still pays coins.
- **The spoils are the night chunk's** (`src/night/spoils.js`), drawing included, so the boot carries only the calendar,
  the count and three lines. A drop may carry its own `step`, `landed` and `taken`; the loot system asks nothing else of it.
- Nametags now read the player's language (`src/game/mobName.js`). They were English in Chinese.

The crate on the ground is drawn from boxes in `src/render/CrateModel.jsx`. A sculpted `crate.glb` replaces what that
component returns and nothing else.
