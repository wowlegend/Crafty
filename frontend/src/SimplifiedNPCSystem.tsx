import React, { Suspense, lazy } from 'react';
import { mobsQuery, alliesQuery, companionsQuery, cratesQuery } from './ecs/world.ts';
import { useGameStore } from './store/useGameStore.jsx';
import { HitNumbers } from './fight/NumbersView.tsx';
import { getItemRarity } from './data/items.ts';
import { MobModel } from './render/MobModel.jsx';
import { PanelBoundary, lazySlot } from './ui/panels/lazyPanels.ts';
import { SpawnerSystem } from './systems/SpawnerSystem.tsx';
import { isRenderableMob } from './systems/corpseSweep.ts';
import { AIWorkerSystem } from './systems/AIWorkerSystem.tsx';
import { useEntities } from './systems/_npcShared.ts';
import { XPOrbSystem } from './systems/XPOrbSystem.tsx';
import { LootSystem } from './systems/LootSystem.tsx';
import { CombatSystem } from './systems/CombatSystem.tsx';
import { BurnSystem } from './systems/BurnSystem.tsx';

const MobStrikes = lazy(() => import('./systems/MobStrikes.tsx'));
const DropsView = lazySlot(() => import('./drops/DropsView.tsx'));


// Mob Model Component with variety - PURE ECS RENDERER
// React.memo on the per-entity renderers (STATE-REVIEW-2026-06-10 #4 mitigation): the useEntities
// bridge re-renders NPCSystem on every entity add/remove; memo + stable miniplex entity refs
// confine that to the changed children — a kill burst (mob remove + N orb adds/removes) now
// reconciles only the changed keys instead of every mounted mob/orb/loot subtree. The full
// DEEPEN (transient query reads in useFrame, no bridge) stays tracked in the PRE-S2B audit.

// Re-exported for the M3 loot/rarity characterization tests, which import
// getItemRarity from this module. M3-T3 routed rarity through the single registry
// in src/data/items.js (removing the local duplicate with its emoji-fallback
// branches), so this re-export now resolves to the registry — resolving the prior
// cross-file divergence with GamePanels (both re-export the same registry function).
/** @internal Exported for the tests that enumerate it. */
export { getItemRarity };

export const NPCSystem = React.memo(function NPCSystemRender() {
  const entities = useEntities(mobsQuery);
  const allies = useEntities(alliesQuery); // S2-B3-M5: bound creatures RENDER again (they left mobsQuery at bind)
  const companions = useEntities(companionsQuery);
  const crates = useEntities(cratesQuery);
  const blood = useGameStore((s) => s.bloodViews); // a lord's crate (night/spoilsViews.tsx)

  return (
    <group>
      <SpawnerSystem />
      <AIWorkerSystem />
      <CombatSystem />
      <BurnSystem />
      <HitNumbers />
      <PanelBoundary><Suspense fallback={null}><MobStrikes /></Suspense></PanelBoundary>
      <XPOrbSystem />
      <LootSystem />

      {entities.filter(isRenderableMob).map(entity => (
        <MobModel key={entity.id} entity={entity} />
      ))}

      {/* S2-B3-M5: the squad — the same parametric MobModel (the jade color lerp from the bind
          already differentiates; a rim treatment is M6-look-judge material). */}
      {[...allies, ...companions].map(entity => (
        <MobModel key={'ally-' + entity.id} entity={entity} />
      ))}

      <DropsView />
      {blood && crates.map((crate) => <blood.Crate key={crate.id} entity={crate} />)}
    </group>
  );
});
