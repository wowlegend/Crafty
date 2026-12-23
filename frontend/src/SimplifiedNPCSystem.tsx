import React, { Suspense, lazy, useRef, useState, useEffect } from 'react';
import { mobsQuery, alliesQuery, companionsQuery } from './ecs/world.ts';
import { GameMethods, type Tint } from './GameMethods.ts';
import { useGameStore } from './store/useGameStore.jsx';
import { DamageNumber, ImpactShockwave } from './render/combatVfx.jsx';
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
import { CombatSystem, type DamageNumber as Numeral, type Shockwave } from './systems/CombatSystem.tsx';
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
  const [damageNumbers, setDamageNumbers] = useState<Numeral[]>([]);
  const [shockwaves, setShockwaves] = useState<Shockwave[]>([]);
  const [lootPops, setLootPops] = useState<Pop[]>([]);
  const [deathFx, setDeathFx] = useState<DeathFx[]>([]);
  const damageId = useRef(0);
  const entities = useEntities(mobsQuery);
  const allies = useEntities(alliesQuery); // S2-B3-M5: bound creatures RENDER again (they left mobsQuery at bind)
  const companions = useEntities(companionsQuery);
  const xpOrbs = useEntities(xpOrbsQuery);
  const lootDrops = useEntities(lootDropsQuery);
  const blood = useGameStore((s) => s.bloodViews); // the blood moon's coins and crates (night/spoilsViews.tsx)

  const removeDamageNumber = (id: number) => {
    setDamageNumbers(prev => prev.filter(d => d.id !== id));
  };

  useEffect(() => {
    GameMethods.spawnXPText = (amount, position) => {
      setDamageNumbers(prev => [...prev, {
        id: damageId.current++,
        isXP: true,
        damage: amount,
        position: [position.x, position.y, position.z]
      }]);
    };
    // The purse a blood monster drops (night/bloodPay.ts), over where it stood; an ordinary kill's comes with the kill.
    GameMethods.spawnCoinText = (coins, [x, y, z]) => {
      setDamageNumbers(prev => [...prev, { id: damageId.current++, damage: coins, type: 'coin', position: [x, y + 0.5, z] }]);
    };
    // M7-T3: the wall slam's label — fired by HurlSystem when the anvil 3x lands.
    GameMethods.spawnAnvilText = (position) => {
      setDamageNumbers(prev => [...prev, {
        id: damageId.current++,
        isAnvil: true,
        damage: 0,
        position: [position.x, position.y + 0.6, position.z]
      }]);
    };
    // The perfect dodge's label (Components.jsx dodge start, game/perfectDodge.js).
    GameMethods.spawnPerfectText = (position) => {
      setDamageNumbers(prev => [...prev, {
        id: damageId.current++,
        isPerfect: true,
        damage: 0,
        position: [position.x, position.y + 0.6, position.z]
      }]);
    };
    // M3c-T2: rarity-tinted pickup pop, fired from the LootSystem collect branch.
    GameMethods.spawnLootPop = (position, color) => {
      setLootPops(prev => [...prev, {
        id: damageId.current++,
        position: [position.x, position.y + 0.1, position.z],
        color
      }]);
    };
    // W2-T5: mob-death flourish -- a t=0 hot flash at the burst centre + a fading ground-ring decal
    // in the mob's hue-preserved colour, fired from the damageMob kill path.
    GameMethods.spawnDeathFx = (position, flashY, color) => {
      setDeathFx(prev => [...prev, {
        id: damageId.current++,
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
      <CombatSystem setDamageNumbers={setDamageNumbers} setShockwaves={setShockwaves} damageId={damageId} />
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

      {damageNumbers.map(dmg => (
        <DamageNumber
          key={dmg.id}
          id={dmg.id}
          damage={dmg.damage}
          isXP={dmg.isXP}
          isAnvil={dmg.isAnvil}
          isPerfect={dmg.isPerfect}
          isCounter={dmg.isCounter}
          big={dmg.big}
          type={dmg.type}
          position={dmg.position}
          onComplete={removeDamageNumber}
        />
      ))}

      {shockwaves.map(wave => (
        <ImpactShockwave
          key={wave.id}
          id={wave.id}
          position={wave.position}
          type={wave.type}
          big={wave.big}
          onComplete={(id: number) => setShockwaves(prev => prev.filter(w => w.id !== id))}
        />
      ))}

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
