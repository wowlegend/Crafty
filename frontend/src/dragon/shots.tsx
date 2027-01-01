// shots.tsx: its fireballs, thrown or rained. Each flies from where it was let go to its mark and keeps that mark on the ground until it bursts
// there, on the player only if they stand on it, or on the old stone it meets on its way.
import { Fragment, useLayoutEffect, useState } from 'react';
import { Quaternion, Vector3, type Group } from 'three';
import { tierDamage } from '../game/bossTier.ts';
import { hurts } from './hurts.ts';
import { GameMethods } from '../GameMethods.ts';
import { DRAGON_MOVES, fireballSource, launchFireball, stepFireball } from '../game/dragonMoves.ts';
import { mayLightHere } from '../net/gentle.ts';
// Each fireball's light mounts with it: from the fixed light pool (render/lightPool.tsx).
import { PooledLight } from '../render/lightPool.tsx';
import { once } from '../utils/once.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { rockLook, rockShape, trailLook, trailShape } from '../render/molten.ts';
import { markLook } from './markLook.ts';
import { DECAL_GEOMETRY, DECAL_LIFT, decalFor, placeDecal } from './marks.ts';
import { spread } from './mouth.ts';
import { finite, type Fireball, type Frame, type Self } from './self.ts';

/** Its burst at tier 0; a returning dragon's scales with its tier. */
const DAMAGE = 18;
/** How much light its burst throws, as the view has it: with no room for it (net/gentle.ts) it bursts in small sparks. */
const BURST_LIT_M = 2;
/** Its mark is filled, as a windup's is at its strike, until it bursts. */
const ballMark = once(() => { const m = markLook('disc'); m.opacity = 0.75; return m; });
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
    const ball = balls.meshes.get(f.id), rock = ball?.children[0];
    ball?.position.copy(f.position);
    if (rock) { rock.rotation.x += delta * 5; rock.rotation.y += delta * 3.1; }
    if (delta > 0) {
      const { dx, dy, dz } = f.flight, way = DRAGON_MOVES.fireball.speed * 0.35;
      if (Math.random() < delta * 55) fire.spark(x - dx * 1.4, y - dy * 1.4, z - dz * 1.4, dx * way + spread(1), dy * way + spread(1), dz * way + spread(1), 1.5, 0.5);
      if (Math.random() < delta * 26) fire.spark(x - dx * 2.6, y - dy * 2.6, z - dz * 2.6, spread(0.7), spread(0.7), spread(0.7), 1.9, 1.3, 'smoke', 0.8);
      if (Math.random() < delta * 30) fire.spark(x, y, z, spread(2.6), spread(2.6), spread(2.6), 0.11, 0.9, 'ember', -5);
    }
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
  d.fire.burst(x, y - 0.6, z, 9, 2.6, 2.8, 1.5, 'smoke', 1.4);
  d.fire.burst(x, y - 0.6, z, 22, 7, lit ? 2.3 : 0.9, 0.6);
  d.fire.burst(x, y - 0.4, z, 20, 8, 0.13, 1, 'ember', -7);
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

const _ahead = new Vector3(0, 0, 1), _way = new Vector3();
/** Its tail lies behind it, the way it came. */
const headed = (q: Quaternion, { dx, dy, dz }: Fireball['flight']) => q.setFromUnitVectors(_ahead, _way.set(dx, dy, dz).normalize());

/** The fight is over: nothing of it stays in the air or on the ground. */
export function clearShots(d: Self) {
  for (const of of [d.balls, d.pools]) if (of.all.length > 0) { of.all = []; of.show([]); }
}

export function Fireballs({ d }: { d: Self }) {
  const [all, show] = useState<Fireball[]>([]);
  useLayoutEffect(() => { d.balls.show = show; return () => { d.balls.show = () => {}; }; }, [d]);
  return all.map((f) => (
    <Fragment key={f.id}>
      <group ref={(el: Group | null) => { if (el) { d.balls.meshes.set(f.id, el); headed(el.quaternion, f.flight); } else d.balls.meshes.delete(f.id); }} position={f.position}>
        <mesh args={[rockShape(), rockLook()]} />
        <mesh args={[trailShape(), trailLook()]} userData={{ roll: (f.id * 7.3) % 31 }} renderOrder={3} />
        <PooledLight color="#f97316" intensity={4.5} distance={10} />
      </group>
      {/* Draped once: this ref runs on every render of the list. */}
      <mesh ref={(el) => { if (el && el.userData.mark !== f.id) { placeDecal(el, f.mark, f.markY, useGameStore.getState().getMobGroundLevel); el.userData.mark = f.id; } }} material={ballMark()} renderOrder={2}>
        <ringGeometry args={DECAL_GEOMETRY.disc} />
      </mesh>
    </Fragment>
  ));
}
