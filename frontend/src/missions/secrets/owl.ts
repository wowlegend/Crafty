// owl.ts: what the stone owl knows. By day it sleeps. From dusk its eyes open and a beam of gold falls from them on
// something small in the grass: a golden mouse. Come near and it runs, and the owl's eyes go with it; the third time it
// goes to ground before the owl, and what it kept comes up. Where it hides is worked out from the world's seed and the
// owl's place, so every friend sees one mouse.
import { climateNoise, getClimateSeed, surfaceBlockAt } from '../../world/climate.ts';
import { chunkTrees } from '../../world/farTrees.ts';
import { siteHash } from '../../world/landmarkDesigns.ts';
import type { Flat } from '../../types/place.ts';
import type { Statue } from './statues.ts';
import { fromStatue, type Kind, type Shared } from './kind.ts';
import { anyPlayerWithin, me } from '../../net/players.ts';
import { spare } from '../../utils/turns.ts';

/** How often the mouse runs before it is home, which is what the record counts: at HOME the chest is up. */
export const HOME = 3;
/** How near a player sends it running, how fast it goes (metres a second), and how long the chest takes to come up, ms. */
export const STARTLE_M = 3.4, RUN_MPS = 8.5, RISE_MS = 1500;
/** The owl's eyes, the top of its head, and where the mouse goes to ground, in the owl's own frame: metres right, up, front. */
export const EYES = Object.freeze({ apart: 0.43, up: 6.95, z: -3.64 });
export const PERCH = Object.freeze({ up: 7.42, z: -4.42 });
export const BURROW = Object.freeze({ x: 0, z: 6.5 });

// To either side by turns, each a little further out.
const HIDES = [[0.95, 12], [-0.62, 16], [0.3, 20]] as const;
const AWRY = [0, 0.22, -0.22, 0.45, -0.45, 0.7], NEARER = [0, -2.5, 2.5, -5];
const DRY_M = 2.6, TREE_M = 2.6;

const ROUND = [-2, -1, 0, 1, 2];
const chunkOf = (owl: Statue) => owl.key.split('_').map(Number) as [cx: number, cz: number];
/** The trees that stand round an owl, `dz` rows of chunks from its own. */
function treesAt(owl: Statue, dz: number): Flat[] {
  const [cx, cz] = chunkOf(owl), trees: Flat[] = [];
  for (const dx of ROUND) chunkTrees(climateNoise(), getClimateSeed(), cx + dx, cz + dz, (x, _y, z) => { trees.push({ x, z }); });
  return trees;
}

/** The three places the mouse hides, in the world: on dry ground about as high as the owl's, clear of trees. */
export function hidesOf(owl: Statue, trees = ROUND.flatMap((dz) => treesAt(owl, dz))): Flat[] {
  const [cx, cz] = chunkOf(owl), side = siteHash(cx, cz, 71) < 0.5 ? -1 : 1;
  const good = (p: Flat) => {
    const g = surfaceBlockAt(p.x, p.z);
    return !g.isWater && Math.abs(g.groundY + 0.5 - owl.y) < DRY_M && !trees.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < TREE_M);
  };
  return HIDES.map(([turn, far], i) => {
    const way = (turn + (siteHash(cx, cz, 72 + i) - 0.5) * 0.3) * side;
    for (const less of NEARER) for (const more of AWRY) {
      const p = fromStatue(owl, { x: Math.sin(way + more) * (far + less), z: Math.cos(way + more) * (far + less) });
      if (good(p)) return p;
    }
    return fromStatue(owl, { x: side * (i % 2 ? -5 : 5), z: 5 }); // the owl's own level ground
  });
}

/** Where the mouse is `ms` after its `n`th run began: how far along that run (`k` 0 to 1), and since when it has sat, ms. */
export function mouseAt(hides: readonly Flat[], burrow: Flat, n: number, ms: number): Flat & { k: number; sat: number } {
  const to = hides[n] ?? burrow, from = hides[n - 1];
  if (!from) return { ...to, k: 1, sat: ms };
  const far = Math.hypot(to.x - from.x, to.z - from.z), takes = (far / RUN_MPS) * 1000, k = Math.min(1, Math.max(0, ms / takes)), e = k * k * (3 - 2 * k);
  // It does not run straight: two bends, none at either end.
  const bend = Math.sin(e * Math.PI * 2) * Math.sin(e * Math.PI) * 1.5 / far;
  return { x: from.x + (to.x - from.x) * e - (to.z - from.z) * bend, z: from.z + (to.z - from.z) * e + (to.x - from.x) * bend, k, sat: ms - takes };
}

/** How near it is seen to wake, and to be asleep; the chest's reach; how long the mouse sits before it can be startled again. */
const AWAKE_M = 60, ASLEEP_M = 15, OPEN_M = 2.6, CATCH_BREATH_MS = 600;

/** Past its last run by so long it has gone to ground, ms. */
const LONG_HOME_MS = 10000;
/** An owl's own among those of every world of this visit. */
const nameOf = (s: Statue) => `${s.key} ${s.x} ${s.y}`;
export const burrowOf = (s: Statue) => fromStatue(s, BURROW);

export interface Owl { hides: Flat[]; burrow: Flat }
export function makeOwl({ found, since, move, ask, last, away, say, sound, once, night }: Shared) {
  const known = new Map<string, Owl>();
  const of = (s: Statue): Owl => {
    const key = nameOf(s);
    let o = known.get(key);
    if (!o) known.set(key, o = { hides: hidesOf(s), burrow: burrowOf(s) });
    return o;
  };
  const mouse = (s: Statue) => { const { hides, burrow } = of(s); return mouseAt(hides, burrow, Math.min(found(s.key), HOME), since(s.key)); };
  // To find the hides takes some thirty milliseconds, for the trees: an owl that comes in sight has a row of them grown in a spare turn at a time.
  const coming = new Set<string>();
  const findAhead = async (s: Statue) => {
    const key = nameOf(s), seed = getClimateSeed(), trees: Flat[] = [];
    if (coming.has(key)) return;
    coming.add(key);
    for (const dz of ROUND) {
      await spare();
      if (known.has(key) || getClimateSeed() !== seed) break;
      trees.push(...treesAt(s, dz));
      if (dz === ROUND.at(-1)) known.set(key, { hides: hidesOf(s, trees), burrow: burrowOf(s) });
    }
    coming.delete(key);
  };
  /** The mouse for the picture: null until its hides are known. One long home needs none. */
  const seen = (s: Statue) => {
    if (found(s.key) >= HOME && since(s.key) > LONG_HOME_MS) return { ...burrowOf(s), k: 1 };
    if (known.has(nameOf(s))) return mouse(s);
    void findAhead(s);
    return null;
  };
  const call = (s: Statue, rate = 1, reach = 90) => sound('owlCall', { x: s.x, y: s.y + EYES.up, z: s.z }, rate, reach);
  /** Whether its chest is up, shut and in reach of the player. */
  const chest = (s: Statue) => found(s.key) === HOME && since(s.key) > RISE_MS && away(me(), burrowOf(s)) < OPEN_M;
  const run: Kind = {
    kind: 'owl',
    prize: { rune: 'secret.owl.rune', coins: 'secret.owl.coins' },
    tick(s, d) {
      const n = found(s.key), up = night();
      if (n >= HOME || (up ? n > 0 || d > AWAKE_M : d > ASLEEP_M) || !once(`${s.key} ${up}`)) return;
      say(up ? 'secret.owl.awake' : 'secret.owl.asleep');
      if (up) call(s);
    },
    lead(s) {
      const n = found(s.key);
      if (n >= HOME || !night()) return;
      const at = mouse(s);
      if (at.sat > CATCH_BREATH_MS && anyPlayerWithin(at.x, at.z, STARTLE_M)) move(s.key, n + 1);
    },
    changed(s, n, here) {
      if (!here || n > HOME) return;
      const { hides, burrow } = of(s), at = hides[n - 1];
      sound('mouseRun', { x: at.x, y: s.y + 0.5, z: at.z });
      call(s, 0.94 + 0.05 * n, 70);
      if (n === 1) say('secret.owl.ran');
      if (n === HOME) { say('secret.owl.home'); sound('gateOpen', { ...burrow, y: s.y }, 1.5); }
    },
    asked: (s, n, by) => (n === HOME && away(by, burrowOf(s)) < OPEN_M + 5 ? last('owl') : null),
    use: (s) => chest(s) && ask(s),
    offer: (s) => (chest(s) ? 'act.chest' : null),
  };
  return { ...run, of, mouse, seen };
}
