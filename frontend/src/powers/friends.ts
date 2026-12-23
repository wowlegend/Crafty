// friends.ts: what a friend throws, as this page shows it (net/partySync.ts): their hand flashes and the spell flies and bursts as it does
// for them. It harms nothing here. Their own page tells the blow (net/mobSync.ts) and what a body holds of it (net/holdSync.ts).
import type { Point } from '../types/place.ts';
import { mobsQuery } from '../ecs/world.ts';
import { SPELL, type Cast } from './elements.ts';
import { heightOf } from './bodies.ts';
import { mayHold } from './deeds.ts';
import { floorAt } from './spells.ts';
import { GameMethods } from '../GameMethods.ts';
import { flights, middle, show, type Flight } from './stage.ts';
import { sound } from './weight.ts';
import { worldNow } from '../game/worldClock.ts';

/** Quick in the hand of a friend, so quick and slow as in one's own (spells.ts QUICK). */
const FLIES: Readonly<Record<Exclude<Cast, 'storm'>, Pick<Flight, 'kind' | 'life' | 'r'> & { speed: number }>> = {
  fire: { kind: 'ball', speed: 30, life: 1700, r: 0.55 }, frost: { kind: 'spear', speed: 52, life: 850, r: 0.75 }, void: { kind: 'star', speed: 11, life: 1500, r: 5 },
};
const BOLT_M = 26;
/** More than this under way is a flood, and the newest are left out. */
const MOST = 60;

/** Where a bolt from `p` along `d` ends: at a body beside its way, a wall, the ground, or its reach. */
function boltEnd(p: Point, d: Point): Point {
  let far = GameMethods.wallBetween?.(p, { x: p.x + d.x * BOLT_M, y: p.y + d.y * BOLT_M, z: p.z + d.z * BOLT_M }) ?? BOLT_M;
  let end: Point | null = null;
  for (const e of mobsQuery.entities) {
    if (!mayHold(e)) continue;
    const c = middle(e, heightOf(e)), x = c.x - p.x, y = c.y - p.y, z = c.z - p.z, along = x * d.x + y * d.y + z * d.z;
    if (along < 0.3 || along > far || Math.hypot(x - d.x * along, y - d.y * along, z - d.z * along) > 0.6 + along * 0.13) continue;
    far = along; end = c;
  }
  if (end) return end;
  for (let m = 1; m < far; m += 1) { const x = p.x + d.x * m, y = p.y + d.y * m, z = p.z + d.z * m, g = floorAt(x, z, y); if (g !== null && y <= g) { far = m; break; } }
  return { x: p.x + d.x * far, y: p.y + d.y * far, z: p.z + d.z * far };
}

/** `spell` leaves a friend's hand at `p`, along `d`. */
export function friendCast(spell: string, p: Point, d: Point) {
  const el = (Object.keys(SPELL) as Cast[]).find((k) => SPELL[k] === spell), len = Math.hypot(d.x, d.y, d.z);
  if (!el || !(len > 0.7) || flights.length > MOST) return;
  const way = { x: d.x / len, y: d.y / len, z: d.z / len };
  show('flash', el, p, 110, 0.32);
  show('motes', el, p, 300, 0.7);
  if (el === 'storm') {
    const to = boltEnd(p, way);
    show('bolt', 'storm', p, 260, 1.15, to);
    show('burst', 'storm', to, 260, 0.9);
    sound('zap', p, 0.8, 30);
    return;
  }
  const { speed, ...of } = FLIES[el];
  flights.push({ ...of, ...p, el, vx: way.x * speed, vy: way.y * speed + (el === 'fire' ? 0.6 : 0), vz: way.z * speed, born: worldNow(), hit: new Set(), worth: 0, by: 'friend', size: 1 });
  sound(el === 'fire' ? 'ignite' : el === 'frost' ? 'hookShot' : 'rune', p, el === 'fire' ? 1.1 : el === 'frost' ? 1.5 : 0.7, 20);
}
