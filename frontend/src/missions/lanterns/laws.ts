// laws.ts: what holds up on the Lantern Road that day, and nowhere else: one to three of these, written at its foot and the same for everybody in the world.
// An island is new for as long as nobody has seen it; a law makes all five new again, and two of them together make a road nobody has walked. Pure.
import { seeded } from '../../utils/maths.ts';
import type { RiftPowers } from '../../game/relics.ts';
import { dayOf, flightOf, legsOf, roadNo } from './rules.ts';

export const ALL_LAWS = ['moon', 'glass', 'burst', 'giants', 'tiny', 'storm', 'fling', 'magic', 'thirst', 'twice', 'swift', 'gifts', 'gold'] as const;
export type RoadLaw = (typeof ALL_LAWS)[number];
/** The colour each is written in. */
export const LAW_COLOR: Readonly<Record<RoadLaw, string>> = Object.freeze({
  moon: '#BFD4FF', glass: '#FF8E7A', burst: '#FF9A3A', giants: '#D9A066', tiny: '#C8F08A', storm: '#8FE3FF', fling: '#9FF0D0', magic: '#C6A2FF', thirst: '#FF6F86', twice: '#B5F2B0', swift: '#FFE27A', gifts: '#FFC4EE', gold: '#FFD24A',
});
/** Not on one road: they undo each other, or make more monsters than an island holds. */
const APART: readonly (readonly [RoadLaw, RoadLaw])[] = [['giants', 'tiny'], ['tiny', 'twice'], ['moon', 'swift']];
/** No more of them than one can keep in mind. */
const MOST = 5;
const agree = (a: RoadLaw, b: RoadLaw) => a !== b && !APART.some((p) => p.includes(a) && p.includes(b));

const shuffled = (roll: () => number): RoadLaw[] => {
  const all = [...ALL_LAWS];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; }
  return all;
};
/** Every one of them leads a day before any leads a second one. */
function leads(day: number): RoadLaw {
  const n = ALL_LAWS.length, round = Math.floor(day / n), of = (r: number) => shuffled(seeded(r * 6113 + 5)), mine = of(round), last = of(round - 1).at(-1);
  if (mine[0] === last) mine.push(mine.shift()!); // nor two days running
  return mine[day % n]!;
}

const known = new Map<number, readonly RoadLaw[]>();
/** `road`: the day, or another road of that day (rules.ts roadNo): one further on keeps the laws of the one before it and has one more; one of a later flight has two or three of its own. */
export function lawsOf(road: number): readonly RoadLaw[] {
  let out = known.get(road);
  if (out) return out;
  const day = dayOf(road), legs = legsOf(road), flight = flightOf(road);
  if (legs > 0) {
    const was = lawsOf(roadNo(day, legs - 1, flight)), more = was.length < MOST ? Array.from({ length: ALL_LAWS.length }, (_, k) => leads(day + 20 + legs * 3 + flight + k)).find((l) => was.every((m) => agree(m, l))) : undefined;
    known.set(road, out = more ? Object.freeze([...was, more]) : was);
    return out;
  }
  if (flight > 0) {
    // Each leads one of thirteen flights before any leads a second one.
    const roll = seeded(road * 13 + 7), mine = [shuffled(seeded(day * 6701 + 3))[(flight - 1) % ALL_LAWS.length]!], many = roll() < 0.6 ? 2 : 3;
    for (const l of shuffled(roll)) if (mine.length < many && mine.every((m) => agree(m, l))) mine.push(l);
    known.set(road, out = Object.freeze(mine));
    return out;
  }
  const u = seeded(day * 104729 + 71)(), many = u < 0.15 ? 1 : u < 0.75 ? 2 : 3, mine = [leads(day)];
  // With it goes whoever leads some days on: so each comes up as often as any other, and none on two days running.
  for (let on = 4; mine.length < many; on += 4) for (let k = 0; k < 4; k++) { const next = leads(day + on + k); if (mine.every((m) => agree(m, next))) { mine.push(next); break; } }
  known.set(road, out = Object.freeze(mine));
  return out;
}

/** What they do to the monsters of an island: how many come, how large each is, how long it stands, how hard it hits, how fast it goes. */
export interface Foes { many: number; size: number; health: number; damage: number; speed: number }
export function foesUnder(laws: readonly RoadLaw[]): Foes {
  const f: Foes = { many: 1, size: 1, health: 1, damage: 1, speed: 1 };
  for (const l of laws) {
    if (l === 'giants') { f.many *= 0.6; f.size *= 2.1; f.health *= 2.6; f.damage *= 1.3; f.speed *= 0.95; }
    if (l === 'tiny') { f.many *= 2; f.size *= 0.55; f.health *= 0.5; f.damage *= 0.65; f.speed *= 1.1; }
    if (l === 'swift') f.speed *= 1.35;
    if (l === 'gifts') { f.health *= 1.3; f.damage *= 1.16; }
    if (l === 'magic') f.health *= 1.2;
    if (l === 'fling') f.many *= 1.4;
  }
  return f;
}

/** How large one of that height is under them: none so small that the grass hides it. */
export const sizeOf = (size: number, tall: number) => (size < 1 ? Math.max(size, Math.min(1, 0.7 / tall)) : size);

/** And to the player, over the powers they hold (game/relics.ts): `might` and `hide` are shares in a hundred, more dealt and less taken. `trial`: while one goes on, and they are not
 *  walking among things to choose from. */
export function lawful(laws: readonly RoadLaw[], own: RiftPowers, trial = true): RiftPowers {
  const out = { ...own };
  for (const l of laws) {
    if (l === 'glass') { out.might = 100 + 2 * (out.might ?? 0); out.hide = 2 * (out.hide ?? 0) - 100; }
    if (l === 'moon') out.pull = 0.34;
    if (l === 'swift' && trial) out.pace = 1.28;
    if (l === 'magic') out.free = 1;
    if (l === 'thirst') out.dry = 1;
  }
  return out;
}

/** WHAT EACH OF THE OTHERS COMES TO. A place that will be struck: how wide, after how long, and what of the most health there is it costs a player, or a monster. */
export interface Strike { readonly r: number; readonly ms: number; readonly player: number; readonly foe: number }
export const BURST: Strike = Object.freeze({ r: 2.9, ms: 900, player: 0.12, foe: 0.4 });
export const BOLT: Strike & { everyMs: number } = Object.freeze({ r: 2.7, ms: 1150, player: 0.16, foe: 0.5, everyMs: 3600 });
/** A wound that sends one flying or floating takes this much of all it has at the least, and does it so often at the most; how fast it flies, m/s, and how high it floats, for how long. */
export const FELT = Object.freeze({ share: 0.04, everyMs: 700 }), FLING_MPS = 17, LIFT = Object.freeze({ ms: 1300, high: 2.2 });
/** What a kill gives back where no flask works, a share of the most health there is. */
export const THIRST_HEALS = 0.09;
/** Whoever gets up once more does it so long after, with this share of what it had. */
export const TWICE = Object.freeze({ ms: 1100, health: 0.45 });
/** Coins a kill lets fall, and a wound takes of those won on the road, at most. */
export const GOLD = Object.freeze({ kill: 2, wound: 3 });
