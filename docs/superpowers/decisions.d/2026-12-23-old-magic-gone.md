# The magic before the powers is deleted (2026-12-23)

The powers (`src/powers/`, `2026-12-23-powers-from-scratch.md`) took over every key the old casting, the void hand, the imbued
cast and the talent tree had. Those four are gone, with the ember prices only they paid.

- **What a friend throws is drawn by the same pictures as the player's own** (`friendCast`, `src/powers/friends.ts`), and the old
  bolts' and impacts' pictures are deleted with their pools.
- **A stun the old chain bolt promised was never given** to anybody, and goes with it: a charged foe that a heavy breaks staggers.
- **Burning ground is the comet's alone** (`src/game/elementZones.ts`); burns are pumped by `src/systems/BurnSystem.tsx`.
- **How many creatures may be bound is one number** (`binds`, `src/game/soulbind.ts`): level 4 brings the binding and two places,
  levels 8 and 12 one more each. A save still writes it as the three talents the version before reads, and a save from before
  the powers keeps every place it had. Its other talents are read once, into runes (`talentsOf`, `src/game/saveSchema.ts`).
- **A relic adds its own number** (`wornAdds`, `src/game/relics.ts`): Ember Fang to the roar, Snare Knot to the snare.
- **The two feats of the old hands** (Voidhand, Elemancer) are earned by the Void's hand and by a break.
- **Intellect makes spells hit harder** (`mindOf`, `src/utils/combat.ts`): a spell is worth the blow in hand, and each point worn
  over what the level gives adds 2%. The old casting read it; for a few hours nothing did, and a crown gave only mana.
