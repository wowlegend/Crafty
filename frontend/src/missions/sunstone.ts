// sunstone.ts — the Mirror Shrine's prize: the hand mirror keeps the sun. A heavy blow throws a flash of daylight the way
// the player looks. What it falls on reels, what is made of the dark is bared, and an eye across a gap wakes. The Toll
// rings all round and close (missions/bell/run.js); this goes far, one way, and stops at a wall.
import type { PlaySpatial } from '../audio/voiceNames.ts';
import { act as request, onAct } from '../net/role.js';

/** How far the flash carries, metres, how wide it opens (the cosine off the look), what it does and how often it comes. */
export const FLASH = Object.freeze({ reach: 15, cos: 0.88, damage: 16, dark: 3, staggerMs: 1900, everyMs: 3500, most: 12 });
/** What the dark keeps alive: daylight burns these `dark` times as hard. */
const OF_THE_DARK = new Set(['zombie', 'skeleton', 'duskhound', 'skitterling']);

interface Point { x: number; y: number; z: number }
interface Mob {
  id: number | string; type: string; position: Point; health: number;
  crusted?: boolean; passive?: boolean; isAlly?: boolean; staggerUntil?: number; windupUntil?: number; bodyRadius?: number;
}
interface Deps {
  getState(): {
    playSpatialSound?: PlaySpatial | null;
    triggerCameraShake?(n: number): void;
    triggerGPUSparks?: ((at: Point, color: string, n: number, kind: string) => void) | null;
  };
  now(): number;
  mobs(): Iterable<Mob>;
  methods: { damageMob?(id: Mob['id'], n: number, kind: string, by: string): unknown };
}
/** What a mission is told of a flash: whether it falls on a point of the world. */
export type FallsOn = (p: Point, more?: number) => boolean;
interface Lit { flash?(on: FallsOn): void; flashed?(mob: Mob): boolean }

/** @param runs the missions, whose own eyes and keepers answer first */
export function makeSunstone({ getState, now, mobs, methods }: Deps, runs: () => Lit[]) {
  let last = -Infinity;
  /** The flash as it is drawn: from where, which way and when. */
  const fx: { at: Point | null; dir: Point; t: number } = { at: null, dir: { x: 0, y: 0, z: 1 }, t: -Infinity };

  onAct('missions.flash', (args: { ids?: unknown } | null) => {
    if (!Array.isArray(args?.ids)) return;
    const ids = new Set(args.ids.slice(0, FLASH.most)), t = now(), s = getState();
    for (const e of [...mobs()]) {
      if (!ids.has(e.id) || !(e.health > 0)) continue;
      s.triggerGPUSparks?.({ x: e.position.x, y: e.position.y + 0.6, z: e.position.z }, '#FFE6A0', 18, 'arcane');
      if (runs().some((r) => r.flashed?.(e)) || e.crusted) continue; // a keeper, which only its own mission opens
      e.staggerUntil = Math.max(e.staggerUntil || 0, t + FLASH.staggerMs);
      e.windupUntil = 0;
      methods.damageMob?.(e.id, FLASH.damage * (OF_THE_DARK.has(e.type) ? FLASH.dark : 1), 'arcane', 'player');
    }
  });

  return {
    fx,
    /** Throw it from the eye `at` along the unit look `dir`. `wallAt(dir, reach)` is how far a throw flies that way. */
    flash(at: Point, dir: Point, wallAt?: (dir: Point, reach: number) => number): boolean {
      const t = now(), s = getState();
      if (t - last < FLASH.everyMs) return false;
      last = t;
      fx.at = { x: at.x, y: at.y, z: at.z };
      fx.dir = { x: dir.x, y: dir.y, z: dir.z };
      fx.t = t;
      s.playSpatialSound?.('sunFlash', [at.x, at.y, at.z], 1, 40);
      s.triggerCameraShake?.(0.6);
      const on: FallsOn = (p, more = 0) => {
        const dx = p.x - at.x, dy = p.y - at.y, dz = p.z - at.z, d = Math.hypot(dx, dy, dz);
        if (d - more > FLASH.reach) return false;
        if (d < 0.5) return true;
        // Near to, a body fills more of the view than its middle says.
        if ((dx * dir.x + dy * dir.y + dz * dir.z) / d < FLASH.cos - Math.min(0.35, (0.6 + more) / d * 0.5)) return false;
        return !wallAt || wallAt({ x: dx / d, y: dy / d, z: dz / d }, d) >= d - more - 0.6;
      };
      for (const r of runs()) r.flash?.(on);
      const ids: Mob['id'][] = [];
      for (const e of mobs()) {
        if (ids.length >= FLASH.most) break;
        if (e.health > 0 && !e.passive && !e.isAlly && e.type !== 'villager' && on(e.position, e.bodyRadius || 0.5)) ids.push(e.id);
      }
      if (ids.length) request('missions.flash', { ids });
      return true;
    },
    reset() { last = -Infinity; fx.at = null; fx.t = -Infinity; },
  };
}
export type Sunstone = ReturnType<typeof makeSunstone>;
