// Lava.tsx: the ground it sets alight. A pool's ring grows and blinks first, and hurts nobody, so that the player can walk clear of it.
import { Fragment, useLayoutEffect, useState } from 'react';
import type { Mesh, Vector3 } from 'three';
import { windupRamp } from '../game/attackTelegraph.ts';
import { tierDamage } from '../game/bossTier.ts';
import { hurts } from './hurts.ts';
import { DRAGON_MOVES, lavaBurns } from '../game/dragonMoves.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { runsTo } from '../world/onTheGround.ts';
import { lavaLook } from '../render/molten.ts';
import { DECAL_GEOMETRY, DECAL_LIFT, placeDecal } from './marks.ts';
import { PooledLight } from '../render/lightPool.tsx';
import type { Frame, Pool, Self } from './self.ts';

/** How long it only warns, on the world's clock: heavier than a monster's 380, as it is wide and must be walked out of. */
const WINDUP_MS = 750;
const LIFE_S = 6, TICK_MS = 500, COOLS_S = 2.2;
/** Each half second in it at tier 0; a returning dragon's scales with its tier. */
const TICK_DAMAGE = 6;
const RADIUS_M = DRAGON_MOVES.lava.radius;

export function pourLava(d: Self, position: Vector3) {
  d.pools.all.push({ id: d.next++, position: position.clone(), life: LIFE_S, lastDamageTime: 0, telegraphUntil: worldNow() + WINDUP_MS });
  d.pools.show([...d.pools.all]);
}

export function stepLava(d: Self, { now, delta, tier, did }: Frame) {
  const { fire, pools } = d;
  let gone = false;
  for (const l of pools.all) {
    l.life -= delta;
    const mesh = pools.meshes.get(l.id), forming = now < l.telegraphUntil;
    if (mesh) { mesh.userData.spread = forming ? 0.1 + 0.9 * windupRamp(now, l.telegraphUntil, WINDUP_MS) : 1; mesh.userData.hot = Math.max(0, Math.min(1, l.life / COOLS_S)); }
    const a = Math.random() * Math.PI * 2, r = RADIUS_M * 0.85 * Math.sqrt(Math.random()), x = l.position.x + Math.cos(a) * r, z = l.position.z + Math.sin(a) * r;
    if (!forming && delta > 0 && l.life > 0.6) {
      if (Math.random() < delta * 22) fire.spark(x, l.position.y + 0.3, z, 0, 1.9, 0, 1.3, 0.75, 'flame', 2.5);
      if (Math.random() < delta * 14) fire.spark(x, l.position.y + 0.2, z, Math.cos(a), 3.4, Math.sin(a), 0.1, 1.1, 'ember', -3);
      if (Math.random() < delta * 5) fire.spark(x, l.position.y + 0.9, z, 0, 1.2, 0, 2, 1.7, 'smoke', 0.6);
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
    <Fragment key={l.id}>
      {/* Laid over the ground once, and a hand's breadth over it: this ref runs on every render of the list. */}
      <mesh ref={(el: Mesh | null) => {
        if (!el) { d.pools.meshes.delete(l.id); return; }
        d.pools.meshes.set(l.id, el);
        if (el.userData.laid) return;
        Object.assign(el.userData, { laid: true, spread: 0, hot: 1, roll: (l.id * 7.3) % 31 });
        placeDecal(el, { shape: 'disc', x: l.position.x, z: l.position.z, radius: RADIUS_M }, l.position.y + DECAL_LIFT, useGameStore.getState().getMobGroundLevel);
        el.position.y -= DECAL_LIFT - 0.1;
      }} material={lavaLook()} renderOrder={1}>
        <ringGeometry args={DECAL_GEOMETRY.disc} />
      </mesh>
      <group position={[l.position.x, l.position.y + 0.9, l.position.z]}><PooledLight color="#ff6a1e" intensity={3.5} distance={8} /></group>
    </Fragment>
  ));
}
