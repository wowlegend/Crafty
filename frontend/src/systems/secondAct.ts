// secondAct.ts: at half its life a great one (game/greatOnes.ts) roars, and the fight asks something new. A cave's giant brings the roof down where the
// player stands; the Silt Warden's wave comes twice (missions/bell/warden.ts reads `missionAct2`); the Gloam comes apart, and two of its shades hunt too; a
// shrine's keeper calls lightning. The kneeling knight has a second half of his own (missions/secrets/knight.ts). Stepped a few times a second on whoever runs it.
import type { EntityId, Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { castHazard } from '../game/mobHazards.ts';
import { DEATH_DISSOLVE_MS } from '../game/deathFx.ts';
import { holdGreat, isDown } from '../game/greatOnes.ts';
import { worldNow } from '../game/worldClock.ts';
import { players, type Player } from '../net/players.ts';
import { later, show } from '../powers/stage.ts';
import { useGameStore } from '../store/useGameStore.tsx';

const HALF = 0.5, ROAR_MS = 1500, QUICKER = 1.12;
/** The roof comes down in a run of rocks, each where the player is then. */
const ROCKS = Object.freeze({ n: 3, apartMs: 640, everyMs: 8200, r: 2.3, warnMs: 980, hurt: 1.1 });
const due = new WeakMap<Mob, number>();

function nearestTo(e: Mob, far = 26): Player | null {
  let best: Player | null = null, least = far;
  for (const p of players()) { const d = Math.hypot(p.x - e.position.x, p.z - e.position.z); if (p.alive && d < least) { least = d; best = p; } }
  return best;
}

function turns(e: Mob, now: number) {
  const s = useGameStore.getState(), { x, y, z } = e.position;
  e.missionAct2 = true;
  holdGreat(e, now + ROAR_MS);
  e.act = ''; e.actPhase = '';
  due.set(e, now + ROAR_MS + 1400);
  s.playSpatialSound?.('roar', [x, y + 1, z], 0.75, 70);
  s.triggerCameraShake?.(2.2);
  show('ring', 'fire', { x, y: y - 0.4, z }, 900, 7);
  if (e.great === 'shrine') e.affix = 'storm';
  if (e.great === 'mirror') for (const side of [-1, 1]) {
    const full = Math.round(e.maxHealth * 0.07);
    s.spawnMob?.(x + Math.cos(e.rotation) * side * 2, z - Math.sin(e.rotation) * side * 2, 'duskhound', null, { source: 'mission', group: 'shades', tag: {
      mission: e.mission, shadeOf: e.id, health: full, maxHealth: full, damage: Math.round(e.damage * 0.55), missionSize: 0.8, isAggro: true, readyAt: now + ROAR_MS + side * 300,
    } });
  }
  e.speed *= QUICKER;
}

/** The roof over a cave's giant. */
function rocks(e: Mob, now: number) {
  if (now < (due.get(e) ?? 0) || isDown(e, now)) return;
  due.set(e, now + ROCKS.everyMs);
  useGameStore.getState().playSpatialSound?.('stoneRise', [e.position.x, e.position.y + 3, e.position.z], 1.5, 60);
  for (let i = 0; i < ROCKS.n; i++) later(i * ROCKS.apartMs, () => {
    const p = nearestTo(e);
    if (!p || e.dyingUntil || !(e.health > 0) || e.missionSleeps) return;
    castHazard({ kind: 'slam', x: p.x, y: p.y - 1.6, z: p.z, r: ROCKS.r, warnMs: ROCKS.warnMs, damage: Math.round(e.damage * ROCKS.hurt), owner: e.id });
  });
}

const stands = (id: EntityId) => { for (const m of mobsQuery.entities) if (m.id === id) return m.health > 0; return false; };

export function stepActs() {
  const now = worldNow();
  for (const e of mobsQuery.entities) {
    if (e.shadeOf !== undefined && !e.remote && e.health > 0 && !stands(e.shadeOf)) { e.health = 0; e.dyingUntil = now + DEATH_DISSOLVE_MS; continue; } // it goes with what it was torn from
    if (!e.great || e.great === 'knight' || e.remote || e.missionSleeps || e.dyingUntil || !(e.health > 0)) continue;
    const left = e.health / (e.maxHealth || 1);
    if (!e.missionAct2) { if (left < HALF && !e.crusted) turns(e, now); continue; }
    if (left > 0.98) { e.missionAct2 = false; e.speed /= QUICKER; continue; } // it lay down again, whole
    if (e.great.startsWith('cave')) rocks(e, now);
  }
}
