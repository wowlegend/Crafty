// rules.ts: what strangers' hands may do to a world they share. Pure: a cell, whose hand, and what was there.
//   What somebody built is theirs: nobody else breaks it, or builds against it closer than KEEP_M once it is a house and not a block.
//   It is so on their plots, of PLOT_M by PLOT_M, where a first block is theirs already. A player has so many, and past those what they
//   built is anybody's to clear away, however much it is: else one hand walls the village in with heaps of it.
//   The village and the ways out of it are everybody's (world/common.ts), and nobody builds or digs there.
//   The room for cells is everybody's too: a household takes a tenth of what is left of it in a day, so it is never all gone, whoever wants that. What
//   stood on nothing and is cleared away takes none.
//   A chest is its owner's. So nothing changes hands here, and a page that lies about its bag enriches nobody.
import { cellKeyParts } from '../utils/cellKey.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { isCommon, isWhole } from '../world/common.ts';

/** A cell as it is kept: its key, what is there (null: as the land was made), whose hand. */
export type Placed = [key: string, block: number | null, whose: string];

/** What the cells do not say and a sleep would lose: which day it is, how many new cells each household took in it, and who with something here has
 *  not built for an hour yet. */
export interface Book { day: number; took: Record<string, number>; young: string[]; /** The plots of who has more standing than is theirs. */ ground?: Record<string, string[]> }

/** Nobody else's hand comes nearer than this to what somebody built, metres. */
const KEEP_M = 3;
/** A plot's side, metres, and how many blocks of one player make a house of what stands on it. */
const PLOT_M = 8, SOLID = 12;
/** The most cells one player may have changed in a world, so many more for each hour they played there, and the most of all; and all of them together. */
const EACH = 6000, AN_HOUR = 500, MOST_EACH = 20000, ALL = 60000;
/** One household takes a day this part of the room that is left. All agents together are one. */
const PART = 1 / 10, DAY_MS = 86_400_000;
/** The plots a player has. */
const PLOTS = 24;
/** A key is free to make, so who has just come has less of both until they have played here for an hour: a house of nine metres, wherever it
 *  lies on the plots. */
const NEW_EACH = 2000, NEW_PLOTS = 4, NEW_MS = 3_600_000;
/** So many plots each way do hold one house, wherever it lies on them: whose plots all lie within that may have them all, new or not. */
const A_HOUSE = 4;
/** Somebody comes back to where they stood unless another has built or dug nearer to it than this since, metres: they might stand in a wall,
 *  in a room with no door or at the foot of a pit. Among their own walls only what touches them counts. */
const BUILT_M = 8, DUG_M = 2, AT_HOME_M = 1;
/** The most chests, the same way: whoever comes in is sent every one. */
const CHESTS_EACH = 20, CHESTS = 300;
/** How many cells a hand may change at once, and how many of them it gets back each second. */
const AT_ONCE = 600, A_SECOND = 5;
/** An agent's hand has less of all of it: a program never tires, and a word in blocks is three hundred of them. */
const AGENT_EACH = 400, AGENT_AT_ONCE = 64, AGENT_A_SECOND = 1;

/** `grew`: whether a tree of the land's own stands or stood in that column. */
export function makeRules(cells: Iterable<Placed>, chests: Iterable<[key: string, whose: string]>, now = () => performance.now(), { book, owners: homes = [], today = () => Math.floor(Date.now() / DAY_MS), grew = () => false, ours = false }: { book?: Book; /** Friends' own village: what one of them built, or put in a chest, all may change. */ ours?: boolean; /** Whose agents some of them are. */ owners?: Iterable<[whose: string, owner: string]>; today?: () => number; grew?: (x: number, z: number) => boolean } = {}) {
  /** `bare`: nothing was there before somebody built in it, as far as is known. */
  const hand = new Map<string, { whose: string; built: boolean; bare: boolean }>();
  const count = new Map<string, number>();
  const owners = new Map(chests);
  const dirty = new Set<string>();
  const left = new Map<string, { n: number; at: number }>();
  const add = (whose: string, n: number) => count.set(whose, Math.max(0, (count.get(whose) ?? 0) + n));

  /** How many blocks of whom stand on each plot; and whose plots are whose. */
  const stands = new Map<string, Map<string, number>>(), plots = new Map<string, Set<string>>();
  /** Who is here: since when, how long they had played before, and from which household; and of who is not, those who were still new. */
  const here = new Map<string, { at: number; played: number; home: string }>(), young = new Set(book?.young);
  let day = book?.day ?? today(), took = new Map(Object.entries(book?.took ?? {}));
  /** Cells that were built in and are empty again. */
  const cleared = new Set<string>();
  const plotOf = (x: number, z: number) => `${Math.floor(x / PLOT_M)}_${Math.floor(z / PLOT_M)}`;
  const solid = (whose: string, plot: string) => (stands.get(plot)?.get(whose) ?? 0) >= SOLID;
  const has = (whose: string, plot: string) => !!plots.get(whose)?.has(plot);
  const age = (whose: string) => { const h = here.get(whose); return h ? h.played + now() - h.at : young.has(whose) || !count.get(whose) ? 0 : Infinity; };
  const isNew = (whose: string) => age(whose) < NEW_MS;
  /** Somebody is here, who has played here for so long before. */
  function came(whose: string, played = age(whose), home = whose, owner?: string) { if (owner) ownerOf.set(whose, owner); here.set(whose, { at: now(), played, home }); young.delete(whose); }
  /** An agent goes by its owner in all that is counted by hand: a key is made in a moment, and the next one's hand is the same. */
  const ownerOf = new Map(homes), handOf = (whose: string) => ownerOf.get(whose) ?? whose, isAgent = (whose: string) => ownerOf.has(whose);
  const stood = (whose: string) => { const by = ownerOf.get(whose); return by === undefined ? count.get(whose) ?? 0 : [...ownerOf].reduce((n, [k, o]) => (o === by ? n + (count.get(k) ?? 0) : n), 0); };
  const known = (whose: string) => { if (!here.has(whose)) came(whose); return here.get(whose)!; };
  /** What a household took today. */
  function tookBy(home: string) {
    if (day !== today()) { day = today(); took = new Map(); }
    return took.get(home) ?? 0;
  }
  /** Whether there is room for one more cell of theirs. */
  function room(whose: string) {
    if (ours) return hand.size < ALL;
    const free = ALL - hand.size, had = tookBy(known(whose).home), hours = age(whose) / 3_600_000;
    return free > 0 && had < (free + had) * PART && stood(whose) < (isAgent(whose) ? AGENT_EACH : hours < 1 ? NEW_EACH : Math.min(MOST_EACH, EACH + hours * AN_HOUR));
  }
  function oneHouse(all: string[]) { const at = all.map((p) => p.split('_').map(Number)); return [0, 1].every((i) => Math.max(...at.map((p) => p[i])) - Math.min(...at.map((p) => p[i])) < A_HOUSE); }
  function claim(whose: string, plot: string) {
    let mine = plots.get(whose);
    if (!mine) plots.set(whose, mine = new Set());
    if (mine.has(plot)) return;
    const fresh = isNew(whose), may = (all: string[]) => all.length <= (fresh ? NEW_PLOTS : PLOTS) || (fresh && oneHouse(all));
    if (!may([...mine, plot])) {
      // What has become a house takes the place of a plot with a block or two on it.
      const slight = solid(whose, plot) ? [...mine].find((p) => !solid(whose, p) && may([...[...mine].filter((q) => q !== p), plot])) : undefined;
      if (slight === undefined) return;
      mine.delete(slight);
    }
    mine.add(plot);
  }
  /** A block of `whose` was put at `key`, or with -1 is gone. */
  function built(whose: string, key: string, n: 1 | -1) {
    const [x, , z] = cellKeyParts(key)!, plot = plotOf(x, z), on = stands.get(plot) ?? new Map<string, number>(), left = (on.get(whose) ?? 0) + n;
    if (left > 0) on.set(whose, left); else { on.delete(whose); plots.get(whose)?.delete(plot); }
    if (on.size) stands.set(plot, on); else stands.delete(plot);
    return plot;
  }

  for (const [k, v, whose] of cells) { const b = v !== null && v > 0; hand.set(k, { whose, built: b, bare: b }); add(whose, 1); if (b) built(whose, k, 1); }
  for (const [whose, its] of Object.entries(book?.ground ?? {})) for (const plot of its) if (stands.get(plot)?.has(whose)) claim(whose, plot);
  for (const [plot, , whose] of [...stands].flatMap(([p, on]) => [...on].map(([who, n]): [string, number, string] => [p, n, who])).sort((a, b) => b[1] - a[1])) claim(whose, plot);

  /** Take one change from what `whose` has left. */
  function spend(whose: string) {
    const by = handOf(whose), t = now(), was = left.get(by), [most, a] = isAgent(whose) ? [AGENT_AT_ONCE, AGENT_A_SECOND] : [AT_ONCE, A_SECOND], n = was ? Math.min(most, was.n + ((t - was.at) / 1000) * a) : most;
    left.set(by, { n: n < 1 ? n : n - 1, at: t });
    return n >= 1;
  }

  /** Whether a cell is what somebody else built, or within KEEP_M of a house of theirs. */
  function anothers(whose: string, key: string, x: number, y: number, z: number) {
    if (ours) return false;
    const here = hand.get(key), at = plotOf(x, z);
    const me = handOf(whose); // what an owner's last agent built is this one's too
    if (here?.built && handOf(here.whose) !== me && has(here.whose, at)) return true;
    const kept = (who: string, plot: string) => handOf(who) !== me && solid(who, plot) && has(who, plot);
    if (![-KEEP_M, KEEP_M].some((dx) => [-KEEP_M, KEEP_M].some((dz) => { const plot = plotOf(x + dx, z + dz); return [...stands.get(plot)?.keys() ?? []].some((who) => kept(who, plot)); }))) return false;
    for (let dy = -KEEP_M; dy <= KEEP_M; dy++) for (let dz = -KEEP_M; dz <= KEEP_M; dz++) for (let dx = -KEEP_M; dx <= KEEP_M; dx++) {
      const h = hand.get(`${x + dx}_${y + dy}_${z + dz}`);
      if (h?.built && kept(h.whose, plotOf(x + dx, z + dz))) return true;
    }
    return false;
  }

  return {
    mayDig(whose: string, key: string, block: number | null, was: number | undefined) {
      const c = cellKeyParts(key);
      if (!c || block === was) return false;
      const [x, y, z] = c;
      if (isCommon(x, z) || (was === undefined && isWhole(x, y, z))) return false;
      if (!ours && (owners.get(key) ?? whose) !== whose) return false;
      if (!hand.has(key) && !room(whose)) return false;
      // Asked of the hand first: to look round a cell is dear, and who asks without end is to pay for it.
      return spend(whose) && !anothers(whose, key, x, y, z);
    },
    /** Why `whose` hand was refused at `key`, for who asks in words. */
    why(whose: string, key: string) {
      const [x, y, z] = cellKeyParts(key)!;
      if (anothers(whose, key, x, y, z)) return `it is within ${KEEP_M} m of what somebody else built`;
      if (!hand.has(key) && !room(whose)) return `so much of yours stands here, or so much was built today, that there is no more room: ${AGENT_EACH} of yours may stand, so take something down`;
      return (left.get(handOf(whose))?.n ?? 1) < 1 ? `your hand is empty: it holds ${AGENT_AT_ONCE} and gets one back each second` : 'the land would not take it';
    },
    dug(whose: string, cells: readonly (readonly [key: string, block: number | null])[]) {
      for (const [k, v] of cells) {
        const was = hand.get(k);
        if (was) { add(was.whose, -1); if (was.built) built(was.whose, k, -1); }
        if (v === null) hand.delete(k); else {
          if (!was) { const { home } = known(whose); took.set(home, tookBy(home) + 1); }
          hand.set(k, { whose, built: v > 0, bare: was?.bare ?? v > 0 });
          add(whose, 1);
          if (v > 0) claim(whose, built(whose, k, 1)); else if (was?.built) cleared.add(k);
        }
        owners.delete(k); // a chest goes with its cell, and the next one there is whoever's puts it
        dirty.add(k);
      }
    },
    came,
    /** They are gone, and grow no older here meanwhile. */
    left(whose: string) { if (here.has(whose) && isNew(whose)) young.add(whose); here.delete(whose); },
    /** Cells that are as the land was made again, for what somebody had built on nothing there is gone: they are forgotten, and take no room. */
    tidy() {
      const gone = [...cleared].filter((k) => {
        const h = hand.get(k), [x, y, z] = cellKeyParts(k)!;
        return h && !h.built && h.bare && y > surfaceBlockAt(x, z).surfaceY && !grew(x, z);
      });
      cleared.clear();
      for (const k of gone) { add(hand.get(k)!.whose, -1); hand.delete(k); dirty.add(k); }
      return gone;
    },
    book(): Book {
      tookBy('');
      // Whose ground is not simply all that something of theirs stands on.
      const more = new Set([...stands].flatMap(([plot, on]) => [...on.keys()].filter((who) => !has(who, plot))));
      return { day, took: Object.fromEntries(took), young: [...count].filter(([whose, n]) => n > 0 && isNew(whose)).map(([whose]) => whose), ground: Object.fromEntries([...more].map((who) => [who, [...plots.get(who) ?? []]])) };
    },
    mayOpen(whose: string, key: string) {
      const of = owners.get(key);
      if (of !== undefined) return ours || of === whose;
      const h = hand.get(key);
      if (!h?.built || (!ours && h.whose !== whose) || owners.size >= CHESTS || [...owners.values()].filter((w) => w === whose).length >= CHESTS_EACH) return false;
      owners.set(key, whose);
      return true;
    },
    /** Whether somebody who comes back may stand where they stood, their feet about `y`. */
    mayStand(whose: string, x: number, y: number, z: number) {
      if (ours) return ![0, 1].some((up) => hand.get(`${Math.floor(x)}_${Math.floor(y) + up}_${Math.floor(z)}`)?.built); // on a floor or in a room of a friend's
      const cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z), home = plotOf(cx, cz), r = has(whose, home) && solid(whose, home) ? AT_HOME_M : BUILT_M;
      for (let dy = -4; dy <= 6; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const h = hand.get(`${cx + dx}_${cy + dy}_${cz + dz}`);
        if (h && h.whose !== whose && (h.built || Math.max(Math.abs(dx), Math.abs(dz)) <= DUG_M)) return false;
      }
      return true;
    },
    /** Whether what `whose` put there is theirs to keep; and whether it is a house's worth by now and is not. */
    keeps(whose: string, key: string) { const [x, , z] = cellKeyParts(key)!; return has(whose, plotOf(x, z)); },
    loose(whose: string, key: string) { const [x, , z] = cellKeyParts(key)!, plot = plotOf(x, z); return !ours && solid(whose, plot) && !has(whose, plot); },
    /** How much of theirs stands on their ground here, when there is a house among it. */
    stands(whose: string) { const its = [...plots.get(whose) ?? []]; return its.some((p) => solid(whose, p)) ? its.reduce((n, p) => n + (stands.get(p)?.get(whose) ?? 0), 0) : 0; },
    /** Who built the block nearest to a place, of those `counts` says yes to, and no farther than `m`; or null. */
    nearest(x: number, y: number, z: number, m: number, counts: (whose: string) => boolean) {
      let who: string | null = null, best = m;
      for (const [k, h] of hand) {
        if (!h.built || !h.whose || !counts(h.whose)) continue;
        const c = cellKeyParts(k)!, d = Math.hypot(c[0] + 0.5 - x, c[1] + 0.5 - y, c[2] + 0.5 - z);
        if (d <= best) { best = d; who = h.whose; }
      }
      return who;
    },
    /** What the hand that built at `key` built within `m` of it. */
    round(key: string, m: number) {
      const [x, y, z] = cellKeyParts(key)!, by = hand.get(key)?.whose, out: string[] = [];
      for (let dy = -m; dy <= m; dy++) for (let dz = -m; dz <= m; dz++) for (let dx = -m; dx <= m; dx++) { const k = `${x + dx}_${y + dy}_${z + dz}`, h = hand.get(k); if (h?.built && h.whose === by && k !== key) out.push(k); }
      return out;
    },
    /** Whether anything here is of `whose` hand. */
    any: (whose: string) => !!count.get(whose),
    /** What somebody goes by for who does not want to see them: an agent by its owner. */
    handOf,
    /** All that `whose` has built or dug. */
    of: (whose: string) => [...hand].filter(([, h]) => h.whose === whose).map(([k]) => k),
    whose: (key: string) => hand.get(key)?.whose ?? '',
    whoseChest: (key: string) => owners.get(key) ?? hand.get(key)?.whose ?? '',
    /** The cells changed since they were last kept. */
    changed: () => [...dirty],
    kept: () => dirty.clear(),
  };
}
