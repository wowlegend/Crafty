import React, { Suspense, lazy, useRef, useState, useEffect } from 'react';
import { mobsQuery, alliesQuery, companionsQuery } from './ecs/world.ts';
import { GameMethods, type Tint } from './GameMethods.ts';
import { useGameStore } from './store/useGameStore.jsx';
import { HitMarks } from './render/HitMarksView.tsx';
import { XPOrbRender, LootDropRender, LootPopRender } from './render/pickupVfx.jsx';
import { DeathFxRender } from './render/deathVfx.jsx';
import { getItemRarity } from './data/items.ts';
import { MobModel } from './render/MobModel.jsx';
import { PanelBoundary } from './ui/panels/lazyPanels.ts';
import { SpawnerSystem } from './systems/SpawnerSystem.tsx';
import { isRenderableMob } from './systems/corpseSweep.ts';
import { AIWorkerSystem } from './systems/AIWorkerSystem.tsx';
import { xpOrbsQuery, lootDropsQuery } from './ecs/world.ts';
import { useEntities } from './systems/_npcShared.ts';
import { XPOrbSystem } from './systems/XPOrbSystem.tsx';
import { LootSystem } from './systems/LootSystem.tsx';
import { CombatSystem } from './systems/CombatSystem.tsx';
import { BurnSystem } from './systems/BurnSystem.tsx';
import type { Triple } from './types/place.ts';

const MobStrikes = lazy(() => import('./systems/MobStrikes.tsx'));


// XP/loot queries + _spawnId/spawnLootDrop + the useEntities miniplex hook hoisted ->
// src/systems/_npcShared.js (v6 de-monolith A1.5). Imported above; CombatSystem uses nextSpawnId().

// AI_TICK_SEC + aggro-growl consts moved with AIWorkerSystem -> src/systems/AIWorkerSystem.jsx (A1.4).

// Mob Model Component with variety - PURE ECS RENDERER
// React.memo on the per-entity renderers (STATE-REVIEW-2026-06-10 #4 mitigation): the useEntities
// bridge re-renders NPCSystem on every entity add/remove; memo + stable miniplex entity refs
// confine that to the changed children — a kill burst (mob remove + N orb adds/removes) now
// reconciles only the changed keys instead of every mounted mob/orb/loot subtree. The full
// DEEPEN (transient query reads in useFrame, no bridge) stays tracked in the PRE-S2B audit.

// --- ECS SYSTEMS ---
// SpawnerSystem extracted -> src/systems/SpawnerSystem.jsx (v6 de-monolith A1.3).

// AIWorkerSystem extracted -> src/systems/AIWorkerSystem.jsx (v6 de-monolith A1.4).

// CombatSystem extracted -> src/systems/CombatSystem.jsx (v6 de-monolith A1.8).

// --- ORCHESTRATOR ---
// EnemyProjectileSystem extracted -> src/systems/EnemyProjectileSystem.tsx (v6 de-monolith A1.2).

// XPOrbSystem extracted -> src/systems/XPOrbSystem.jsx (v6 de-monolith A1.6).

// --- Physical Loot Helpers ---
// Re-exported for the M3 loot/rarity characterization tests, which import
// getItemRarity from this module. M3-T3 routed rarity through the single registry
// in src/data/items.js (removing the local duplicate with its emoji-fallback
// branches), so this re-export now resolves to the registry — resolving the prior
// cross-file divergence with GamePanels (both re-export the same registry function).
/** @internal Exported for the tests that enumerate it. */
export { getItemRarity };

// LootSystem extracted -> src/systems/LootSystem.jsx (v6 de-monolith A1.7).

interface Pop { id: number; position: Triple; color: Tint }
interface DeathFx extends Pop { flashY: number }

export const NPCSystem = React.memo(function NPCSystemRender() {
  const [lootPops, setLootPops] = useState<Pop[]>([]);
  const [deathFx, setDeathFx] = useState<DeathFx[]>([]);
  const popId = useRef(0);
  const entities = useEntities(mobsQuery);
  const allies = useEntities(alliesQuery); // S2-B3-M5: bound creatures RENDER again (they left mobsQuery at bind)
  const companions = useEntities(companionsQuery);
  const xpOrbs = useEntities(xpOrbsQuery);
  const lootDrops = useEntities(lootDropsQuery);
  const blood = useGameStore((s) => s.bloodViews); // the blood moon's coins and crates (night/spoilsViews.tsx)

  useEffect(() => {
    // M3c-T2: rarity-tinted pickup pop, fired from the LootSystem collect branch.
    GameMethods.spawnLootPop = (position, color) => {
      setLootPops(prev => [...prev, {
        id: popId.current++,
        position: [position.x, position.y + 0.1, position.z],
        color
      }]);
    };
    // W2-T5: mob-death flourish -- a t=0 hot flash at the burst centre + a fading ground-ring decal
    // in the mob's hue-preserved colour, fired from the damageMob kill path.
    GameMethods.spawnDeathFx = (position, flashY, color) => {
      setDeathFx(prev => [...prev, {
        id: popId.current++,
        position,
        flashY,
        color
      }]);
    };
  }, []);

  return (
    <group>
      <SpawnerSystem />
      <AIWorkerSystem />
      <CombatSystem />
      <BurnSystem />
      <HitMarks />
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

      {xpOrbs.map(orb => (orb.coin ? null : <XPOrbRender key={orb.id} entity={orb} />))}
      {blood && <blood.Coins />}

      {lootDrops.map(loot => (loot.crate && blood
        ? <blood.Crate key={loot.id} entity={loot} />
        : <LootDropRender key={loot.id} entity={loot} />))}

      {lootPops.map(pop => (
        <LootPopRender
          key={pop.id}
          id={pop.id}
          position={pop.position}
          color={pop.color}
          onComplete={(id: number) => setLootPops(prev => prev.filter(p => p.id !== id))}
        />
      ))}

      {deathFx.map(fx => (
        <DeathFxRender
          key={fx.id}
          id={fx.id}
          position={fx.position}
          flashY={fx.flashY}
          color={fx.color}
          onComplete={(id: number) => setDeathFx(prev => prev.filter(f => f.id !== id))}
        />
      ))}
    </group>
  );
});
