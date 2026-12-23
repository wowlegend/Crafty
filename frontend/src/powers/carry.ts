// carry.ts: the player's own body carried somewhere by a power: a straight dash or an arc, over in a moment, and what happens
// where it ends. The storm step (spells.ts) is its own, since a bolt is there before it has left.
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { GameMethods } from '../GameMethods.ts';
import { bodyRadius } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { floorAt, playerBody } from './spells.ts';

interface Carry { from: THREE.Vector3; to: THREE.Vector3; at: number; ms: number; high: number; end(): void }
let going: Carry | null = null;
export const carried = () => going !== null;
const _way = new THREE.Vector3(), _p = new THREE.Vector3();

/** Carry the player to just before `on` (or to a place), `ms` long and `high` metres up in the middle. False when a wall is in the way. */
export function carryTo(on: Mob | Point, ms: number, high: number, end: () => void): boolean {
  const b = playerBody()?.translation();
  if (!b || going) return false;
  const mob = 'position' in on ? on : null, p = mob ? mob.position : (on as Point);
  _way.set(p.x - b.x, p.y + (mob ? 0.4 : 0) - b.y, p.z - b.z);
  const d = _way.length(), far = Math.max(0, d - (mob ? 1.5 + bodyRadius(mob) : 0));
  if (far < 0.4) { end(); return true; }
  _way.divideScalar(d);
  for (const dy of [-0.4, 0.4]) { const hit = GameMethods.castWorldRay?.({ x: b.x, y: b.y + dy + high * 0.3, z: b.z }, _way, far); if (hit && hit.toi < far - 0.8) return false; }
  const to = new THREE.Vector3(b.x, b.y, b.z).addScaledVector(_way, far), g = floorAt(to.x, to.z, to.y + 0.5);
  if (g !== null) to.y = Math.max(to.y, g + 0.95);
  going = { from: new THREE.Vector3(b.x, b.y, b.z), to, at: worldNow(), ms, high, end };
  return true;
}
export function stepCarry() {
  if (!going) return;
  const c = going, b = playerBody();
  if (!b || !useGameStore.getState().isAlive) { going = null; return; }
  const u = Math.min(1, (worldNow() - c.at) / c.ms);
  _p.lerpVectors(c.from, c.to, 1 - (1 - u) ** 1.6);
  _p.y += Math.sin(u * Math.PI) * c.high;
  const g = floorAt(_p.x, _p.z, _p.y);
  if (g !== null && _p.y < g + 0.95) _p.y = g + 0.95;
  b.setTranslation({ x: _p.x, y: _p.y, z: _p.z }, true);
  GameMethods.loft?.(0);
  if (u >= 1) { going = null; c.end(); }
}
export function dropCarry() { going = null; }
