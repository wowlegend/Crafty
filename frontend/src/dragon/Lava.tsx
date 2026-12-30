// Lava.tsx: the ground it sets alight. A pool's ring grows and blinks first, and hurts nobody, so that the player can walk clear of it.
import { useLayoutEffect, useState } from 'react';
import type { Vector3 } from 'three';
import { windupRamp } from '../game/attackTelegraph.ts';
import { tierDamage } from '../game/bossTier.ts';
import { hurts } from './hurts.ts';
import { DRAGON_MOVES, lavaBurns } from '../game/dragonMoves.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { runsTo } from '../world/onTheGround.ts';
import type { Frame, Glow, Pool, Self } from './self.ts';

/** How long it only warns, on the world's clock: heavier than a monster's 380, as it is wide and must be walked out of. */
const WINDUP_MS = 750;
const LIFE_S = 6, TICK_MS = 500;
/** Each half second in it at tier 0; a returning dragon's scales with its tier. */
const TICK_DAMAGE = 6;
const RADIUS_M = DRAGON_MOVES.lava.radius;

export function pourLava(d: Self, position: Vector3) {
  d.pools.all.push({ id: d.next++, position: position.clone(), life: LIFE_S, lastDamageTime: 0, telegraphUntil: worldNow() + WINDUP_MS });
  d.pools.show([...d.pools.all]);
}

export function stepLava(d: Self, { now, delta, clock, tier, did }: Frame) {
  const { fire, pools } = d;
  let gone = false;
  for (const l of pools.all) {
    l.life -= delta;
    const mesh = pools.meshes.get(l.id), forming = now < l.telegraphUntil;
    if (mesh && forming) {
      mesh.material.opacity = 0.25 + 0.4 * Math.abs(Math.sin(now * 0.0063));
      mesh.scale.setScalar(0.4 + 0.6 * windupRamp(now, l.telegraphUntil, WINDUP_MS));
    } else if (mesh) {
      mesh.material.opacity = 0.5 * Math.max(0, l.life / LIFE_S);
      mesh.scale.setScalar(1.0 + Math.sin(clock * 4) * 0.05);
    }
    if (!forming && delta > 0 && l.life > 0.6 && Math.random() < delta * 26) {
      const a = Math.random() * Math.PI * 2, r = RADIUS_M * Math.sqrt(Math.random());
      fire.spark(l.position.x + Math.cos(a) * r, l.position.y + 0.2, l.position.z + Math.sin(a) * r, 0, 1.6, 0, 1.5, 0.8, 'flame', 2.5);
    }
    if (!forming && lavaBurns(l.position, did.player) && now - l.lastDamageTime > TICK_MS && runsTo(l.position, did.player)) {
      l.lastDamageTime = now;
      useGameStore.getState().damagePlayer?.(hurts(tierDamage(TICK_DAMAGE, tier)), 'Burning Lava AOE', [l.position.x, l.position.y, l.position.z]);
    }
    if (l.life <= 0) gone = true;
  }
  if (gone) { pools.all = pools.all.filter((l) => l.life > 0); pools.show([...pools.all]); }
}

export function Lava({ d }: { d: Self }) {
  const [all, show] = useState<Pool[]>([]);
  useLayoutEffect(() => { d.pools.show = show; return () => { d.pools.show = () => {}; }; }, [d]);
  return all.map((l) => (
    <mesh key={l.id} ref={(el: Glow | null) => { if (el) d.pools.meshes.set(l.id, el); else d.pools.meshes.delete(l.id); }} position={l.position} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <ringGeometry args={[0.1, RADIUS_M, 32]} />
      <meshBasicMaterial color="#ef4444" transparent opacity={0.4} depthWrite={false} />
    </mesh>
  ));
}
