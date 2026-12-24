// see.js: what the robot can see. It plays the build players get, so it looks through two doors that ship: the store on
// window, and window.__craftyEyes (src/robotEyes.ts), which only reads.
import { nearestShrine as shrineFrom } from '../../../src/world/shrines.js';
import { seedClimate } from '../../../src/world/climate.js';
import { isHostile } from '../../../src/combat/targeting.js';

export const S = () => window.useGameStore.getState();
export const eyes = () => window.__craftyEyes;
export const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Where the player's body is, its middle; `feet` is the ground under it. */
export function body() {
  const t = S().playerRigidBodyRef?.current?.translation?.();
  return t ? { x: t.x, y: t.y, z: t.z, feet: t.y - 0.9 } : null;
}
export const eye = () => { const c = S().gameCamera.position; return { x: c.x, y: c.y, z: c.z }; };
/** Which way the view looks, degrees: round, and up. */
export const looks = () => { const r = S().gameCamera.rotation; return [r.y, r.x].map((v) => Math.round((v * 1800) / Math.PI) / 10); };
/** Everybody who is there: monsters, wild creatures, the village's people, and who follows the hero (`isAlly`), whom the game keeps on a list of their own. */
export const mobs = () => [...eyes().mobs.entities, ...eyes().squad.entities];
export const villager = (role) => mobs().find((e) => e.isNPC && e.role === role);

/** Everything that would fight back within `m` metres, nearest first; the dragon by its nearest part. */
export function foes(m = 14, up = 5) {
  const p = body();
  if (!p) return [];
  const out = [];
  for (const e of mobs()) {
    if (!isHostile(e) || e.isAlly) continue;
    const d = far(e.position, p);
    if (d < m && Math.abs(e.position.y - p.y) < up) out.push({ e, d, at: e.position, up: e.position.y - p.y });
  }
  const b = eyes().boss;
  if (b.active && b.health > 0) {
    const part = [b.position, ...b.hitPoints].sort((x, y) => far(x, p) - far(y, p))[0];
    if (far(part, p) < Math.max(m, 60)) out.push({ e: b, d: far(part, p), at: part, up: part.y - p.y, boss: true });
  }
  return out.sort((a, c) => a.d - c.d);
}

export const count = (key) => S().inventory?.blocks?.[key] ?? 0;
export const mission = (id) => eyes().missions()[id];

/** The nearest unlit shrine, as the compass leads to it. */
export function nearestShrine(chunks = 40) {
  seedClimate(S().worldSeed);
  const p = body(), lit = S().litShrines ?? [];
  const best = shrineFrom(p.x, p.z, chunks, (key) => lit.includes(key));
  return best && { x: best.worldX, z: best.worldZ, y: best.surfaceY, key: `${best.cx}_${best.cz}` };
}

function inMission(id, p) {
  const m = mission(id), l = m?.local?.(p.x, p.feet, p.z);
  return m && { goal: m.goal(), local: l && ['x', 'h', 'z'].map((k) => +l[k].toFixed(1)), record: m.record() };
}
/** One line of where things stand, for a failure's message. */
export function state() {
  const s = S(), p = body();
  const r = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
  return {
    at: p && [r(p.x), r(p.y), r(p.z)], health: `${r(s.playerHealth)}/${s.maxHealth}`, alive: s.isAlive, level: s.level, coins: s.coins,
    day: s.isDay, night: s.nightCount, story: s.questSpine, missionHere: s.missionHere, ...(s.missionHere && p ? inMission(s.missionHere, p) : {}),
    foes: p ? foes(20).slice(0, 4).map((f) => `${f.e.type ?? 'dragon'} ${r(f.d)} m`) : [], panel: openPanel(),
  };
}
export function openPanel() {
  const s = S();
  return Object.keys(s).filter((k) => /^show[A-Z]/.test(k) && s[k] === true).concat(s.endingPending ? ['victory'] : []);
}
