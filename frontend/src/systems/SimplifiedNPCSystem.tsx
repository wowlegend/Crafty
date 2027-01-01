import React from 'react';
import { mobsQuery, alliesQuery, companionsQuery, cratesQuery, residentsQuery } from '../ecs/world.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { HitNumbers } from '../fight/NumbersView.tsx';
import { MobModel } from '../render/MobModel.jsx';
import { embers } from '../render/burnAway.ts';
import { PuffFire } from '../render/puffFire.tsx';
import { lazySlot } from '../utils/late.ts';
import { SpawnerSystem } from './SpawnerSystem.tsx';
import { isRenderableMob } from './corpseSweep.ts';
import { AIWorkerSystem } from './AIWorkerSystem.tsx';
import { useEntities } from './_npcShared.ts';
import { XPOrbSystem } from './XPOrbSystem.tsx';
import { LootSystem } from './LootSystem.tsx';
import { CombatSystem } from './CombatSystem.tsx';

const MobStrikes = lazySlot(() => import('./MobStrikes.tsx'));
const DropsView = lazySlot(() => import('../drops/DropsView.tsx'));

export const NPCSystem = React.memo(function NPCSystemRender() {
  const entities = useEntities(mobsQuery);
  const allies = useEntities(alliesQuery);
  const companions = useEntities(companionsQuery);
  const residents = useEntities(residentsQuery);
  const crates = useEntities(cratesQuery);
  const blood = useGameStore((s) => s.bloodViews); // a lord's crate (night/spoilsViews.tsx)

  return (
    <group>
      <SpawnerSystem />
      <AIWorkerSystem />
      <CombatSystem />
      <HitNumbers />
      <MobStrikes />
      <XPOrbSystem />
      <LootSystem />

      {entities.filter(isRenderableMob).map(entity => (
        <MobModel key={entity.id} entity={entity} />
      ))}

      {/* The squad: the same model, in jade. Two braided into one keep the first's id, and what they became is another body. */}
      {[...allies, ...companions, ...residents].map(entity => (
        <MobModel key={`ally-${entity.id}-${entity.type}`} entity={entity} />
      ))}

      <PuffFire fire={embers} />
      <DropsView />
      {blood && crates.map((crate) => <blood.Crate key={crate.id} entity={crate} />)}
    </group>
  );
});
