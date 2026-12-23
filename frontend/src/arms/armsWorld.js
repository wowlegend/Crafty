// armsWorld.js — what a weapon leaves in the world once it has been swung: a thrown axe, a wave of light off a great
// sword, shards about to reach the next frozen monster, bolts, rings and ice. Plain records in module state, stepped on
// world time by arms/ArmsVfx.jsx, which draws them; nothing here touches React or THREE.
import { mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { canPlayerDamage } from '../combat/targeting.js';
import { bossCombat, BOSS_TARGET_ID, BOSS_BODY_RADIUS } from '../game/bossCombat.js';
import { worldNow } from '../game/worldClock.js';
import { bodySizeOf } from '../game/mobSlide.js';
import { SHARD_RADIUS, SHARD_SHARE, SHARD_DELAY_MS, isFrozen } from '../game/frost.js';

/** The flights: `{ kind: 'axe' | 'wave', x, y, z, dx, dz, gone, reach, speed, back, width, damage, onHit, hit:Set, w }`. */
export const flights = [];
/** Blows due later on the world clock: `{ at, id, damage }`. */
const due = [];
/** One-shot pictures for ArmsVfx: `{ kind, at, life, x, y, z, ... }`, dropped when their life is over. */
export const pictures = [];

const PICTURE_CAP = 48;
/** Show one picture from world time now for `life` ms. */
export function show(kind, life, fields) {
  if (pictures.length >= PICTURE_CAP) pictures.shift();
  const p = { kind, at: worldNow(), life, ...fields };
  pictures.push(p);
  return p;
}

/** Everything the player may hit within `r` (flat) of (x, z), feet within `up` of `y`; the dragon as its target id. */
export function* reached(x, y, z, r, up = 3) {
  for (const e of mobsQuery.entities) {
    if (!canPlayerDamage(e) || Math.abs(e.position.y - y) > up) continue;
    if (Math.hypot(e.position.x - x, e.position.z - z) <= r + bodyRadius(e)) yield e;
  }
}
export const bodyRadius = (e) => { const [w, , d] = bodySizeOf(e); return Math.max(w, d) / 2; };

/** Whether the dragon's head, chest or hips come within `r` of the segment from (x, y, z) along (dx, dz) for `len`. */
export function dragonOnLine(x, y, z, dx, dz, len, r) {
  if (!bossCombat.active || !(bossCombat.health > 0)) return false;
  const pts = bossCombat.hitPoints.length ? bossCombat.hitPoints : [bossCombat.position];
  for (const p of pts) {
    if (!p || Math.abs(p.y - y) > 3.2) continue;
    const along = Math.min(len, Math.max(0, (p.x - x) * dx + (p.z - z) * dz));
    if (Math.hypot(p.x - x - dx * along, p.z - z - dz * along) <= r + BOSS_BODY_RADIUS) return true;
  }
  return false;
}

export function launch(f) {
  flights.push({ gone: 0, back: false, hit: new Set(), spin: 0, ...f });
}

/** The shards of a monster that broke at `at` ({ x, y, z }): everything near takes some, and the frozen break in turn. */
export function throwShards(at, maxHealth) {
  const now = worldNow();
  show('burst', 700, { x: at.x, y: at.y + 0.9, z: at.z, seed: Math.random() });
  for (const e of reached(at.x, at.y, at.z, SHARD_RADIUS)) {
    if (e.passive) continue;
    const far = Math.hypot(e.position.x - at.x, e.position.z - at.z);
    due.push({ at: now + SHARD_DELAY_MS * (isFrozen(e, now) ? 0.6 + far / SHARD_RADIUS : 0.4), id: e.id, damage: Math.max(4, Math.round(maxHealth * SHARD_SHARE)) });
  }
}

/** A blow of `damage` on `id` after `ms` of world time. */
export const strikeLater = (id, damage, ms) => { due.push({ at: worldNow() + ms, id, damage }); };

/** One frame: `dt` world seconds, `player` where a thrown axe comes back to. */
export function stepArms(dt, player) {
  const now = worldNow();
  for (let i = due.length - 1; i >= 0; i--) {
    if (due[i].at > now) continue;
    const [d] = due.splice(i, 1);
    GameMethods.damageMob?.(d.id, d.damage, 'iceball', 'player', false);
  }
  for (let i = pictures.length - 1; i >= 0; i--) if (now - pictures[i].at > pictures[i].life) pictures.splice(i, 1);
  if (dt <= 0) return;
  for (let i = flights.length - 1; i >= 0; i--) if (stepFlight(flights[i], dt, player)) flights.splice(i, 1);
}

/** Moves one flight; true when it is over. */
function stepFlight(f, dt, player) {
  f.spin += dt * 22;
  const step = f.speed * dt;
  if (f.back) {
    const tx = player.x - f.x, ty = player.y + 0.2 - f.y, tz = player.z - f.z;
    const d = Math.hypot(tx, ty, tz);
    if (d <= step + 0.8) return true;
    f.dx = tx / d;
    f.dz = tz / d;
    f.y += (ty / d) * step;
  }
  f.x += f.dx * step;
  f.z += f.dz * step;
  f.gone += step;
  for (const e of reached(f.x, f.y - 0.5, f.z, f.width)) if (!f.hit.has(e.id)) { f.hit.add(e.id); f.onHit(e, f); }
  if (!f.hit.has(BOSS_TARGET_ID) && dragonOnLine(f.x, f.y, f.z, f.dx, f.dz, 0, f.width)) { f.hit.add(BOSS_TARGET_ID); f.onHit(null, f); }
  if (f.gone < f.reach) return false;
  if (f.kind === 'axe' && !f.back) { f.back = true; f.hit.clear(); return false; }
  return !f.back;
}

/** @internal Tests, and a world left behind. */
export function resetArms() {
  flights.length = 0;
  due.length = 0;
  pictures.length = 0;
}
