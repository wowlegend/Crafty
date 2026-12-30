// shots.tsx: its fireballs, thrown or rained. Each flies from where it was let go to its mark and keeps that mark on the ground until it bursts
// there, on the player only if they stand on it, or on the old stone it meets on its way.
import { Fragment, useLayoutEffect, useState } from 'react';
import { DoubleSide, Vector3, type Mesh } from 'three';
import { tierDamage } from '../game/bossTier.ts';
import { hurts } from './hurts.ts';
import { GameMethods } from '../GameMethods.ts';
import { DRAGON_MOVES, fireballSource, launchFireball, stepFireball } from '../game/dragonMoves.ts';
import { mayLightHere } from '../net/gentle.ts';
// Each fireball's light mounts with it: from the fixed light pool (render/lightPool.tsx).
import { PooledLight } from '../render/lightPool.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { MARK_COLOR } from './GroundMarks.tsx';
import { DECAL_GEOMETRY, DECAL_LIFT, decalFor, placeDecal } from './marks.ts';
import { spread } from './mouth.ts';
import { finite, type Fireball, type Frame, type Self } from './self.ts';

/** Its burst at tier 0; a returning dragon's scales with its tier. */
const DAMAGE = 18;
/** How much light its burst throws, as the view has it: with no room for it (net/gentle.ts) it bursts in small sparks. */
const BURST_LIT_M = 2;
/** Its mark is as bright as a windup's at its strike, until it bursts. */
const MARK_OPACITY = 0.75;
/** The bursts a spec can read. */
const BURST_LOG = 8;

export function throwFireball(d: Self, from: Point, at: Point) {
  const flight = launchFireball(from, at), ground = useGameStore.getState().getMobGroundLevel?.(at.x, at.z);
  d.balls.all.push({
    id: d.next++, flight, position: new Vector3(flight.x, flight.y, flight.z),
    mark: decalFor({ move: 'fireball', at, radius: DRAGON_MOVES.fireball.radius }, null)!, // a fireball's always has one
    markY: (finite(ground) ? ground : at.y) + DECAL_LIFT,
    life: 3.5,
  });
  d.balls.show([...d.balls.all]);
}

/** The rain of fire, each ember let go in its turn, from high over its mark. */
export function stepRain(d: Self, { now }: Frame) {
  const [ember] = d.rain;
  if (!ember || now < ember.due) return;
  d.rain.shift();
  throwFireball(d, { x: ember.at.x + 9, y: ember.at.y + 34, z: ember.at.z + 5 }, ember.at);
}

export function stepFireballs(d: Self, { delta, tier, did }: Frame) {
  const { fire, balls } = d;
  let gone = false;
  for (const f of balls.all) {
    const outcome = stepFireball(f.flight, delta, did.player, GameMethods.wallBetween), { x, y, z } = f.flight;
    f.position.set(x, y, z);
    f.life -= delta;
    balls.meshes.get(f.id)?.position.copy(f.position);
    if (delta > 0) for (let i = 0; i < 2; i++) fire.spark(x, y, z, spread(1.2), spread(1.2), spread(1.2), 1.5, 0.45);
    if (outcome !== 'flying') {
      f.life = -1;
      burst(d, f, outcome === 'hit', tier);
    }
    if (f.life <= 0) gone = true;
  }
  if (gone) { balls.all = balls.all.filter((f) => f.life > 0); balls.show([...balls.all]); }
}

function burst(d: Self, { position: { x, y, z }, flight }: Fireball, hit: boolean, tier: number) {
  const s = useGameStore.getState();
  const lit = mayLightHere('glint', { x, y, z }, BURST_LIT_M);
  d.fire.burst(x, y - 0.6, z, 22, 7, lit ? 2 : 0.8, 0.6);
  s.playSpatialSound?.('magicExplosion', [x, y, z], 0.9, 25);
  if (hit) {
    s.damagePlayer?.(hurts(tierDamage(DAMAGE, tier)), 'Dragon Fireball impact', fireballSource(flight));
    s.triggerCameraShake?.(1.4);
  }
  if (!import.meta.env.DEV) return;
  d.bursts.count += 1;
  d.bursts.log.push({ x: flight.x, z: flight.z, hit, at: { x: flight.at.x, z: flight.at.z } });
  if (d.bursts.log.length > BURST_LOG) d.bursts.log.shift();
}

/** The fight is over: nothing of it stays in the air or on the ground. */
export function clearShots(d: Self) {
  for (const of of [d.balls, d.pools]) if (of.all.length > 0) { of.all = []; of.show([]); }
}

export function Fireballs({ d }: { d: Self }) {
  const [all, show] = useState<Fireball[]>([]);
  useLayoutEffect(() => { d.balls.show = show; return () => { d.balls.show = () => {}; }; }, [d]);
  return all.map((f) => (
    <Fragment key={f.id}>
      <mesh ref={(el: Mesh | null) => { if (el) d.balls.meshes.set(f.id, el); else d.balls.meshes.delete(f.id); }} position={f.position}>
        <sphereGeometry args={[0.32, 12, 12]} />
        <meshBasicMaterial color="#ffd8a0" toneMapped={false} />
        <PooledLight color="#f97316" intensity={2.0} distance={6} />
      </mesh>
      {/* Draped once: this ref runs on every render of the list. */}
      <mesh ref={(el) => { if (el && el.userData.mark !== f.id) { placeDecal(el, f.mark, f.markY, useGameStore.getState().getMobGroundLevel); el.userData.mark = f.id; } }} renderOrder={2}>
        <ringGeometry args={DECAL_GEOMETRY.disc} />
        <meshBasicMaterial color={MARK_COLOR} transparent opacity={MARK_OPACITY} depthWrite={false} toneMapped={false} side={DoubleSide} />
      </mesh>
    </Fragment>
  ));
}
