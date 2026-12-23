# The magic before the powers is deleted (2026-12-23)

The powers (`src/powers/`, `2026-12-23-powers-from-scratch.md`) took over every key the old casting, the void hand, the imbued
cast and the talent tree had. Those four are gone, with the ember prices only they paid.

- **What a friend throws is still drawn with the old pictures** (`src/net/ui/FriendSpells.tsx`, `src/render/spellVfx.jsx`), loaded
  only with friends.
- **Burning ground is the comet's alone** (`src/game/elementZones.ts`); burns are pumped by `src/systems/BurnSystem.tsx`.
- **Binding is a yes or no** (`binds`, `src/arms/verbGifts.ts`) that level 4 gives. A save still writes it as the talent
  `soulbind_snare`, so the version before opens it. A save from before the powers has its talents read once, into runes
  (`talentsOf`, `src/game/saveSchema.ts`).
- **A relic adds its own number** (`wornAdds`, `src/game/relics.ts`): Ember Fang to the roar, Snare Knot to the snare.
- **Two feats can no longer be earned** (Voidhand, Elemancer). They stay in the Journal for whoever has them.
