// mend.ts: the world was broken, and every mission mends its own place. By each stands a great round stone in pieces, a bare
// tree beside it. Once the mission is done the pieces rise and join, gold runs through the cracks, and the tree comes into
// coral leaf. What stands there after is a haven: no monster comes up near it and a fall rises at it (game/lights.ts).
//
// The mending waits for someone to see it: a mission can end far from its place (the pup's does, at the Hearth), and a
// world from before this has missions already done. Which are mended is the world's: the missions' records' `mend`.
import { act, onAct } from '../../net/role.ts';
import { me } from '../../net/players.ts';
import { climateNoise } from '../../world/climate.js';
import { columnSurface } from '../../world/columnSurface.js';
import { loadedTrees } from '../../world/loadedTrees.js';
import { TREE_KIND } from '../../world/treeKinds.js';
import { blockingSurfaceUp } from '../../input/inputLive.js';
import type { GameState } from '../../store/gameState.ts';
import type { MissionDeps, MissionRun, Placed } from '../types.ts';
import type { Flat } from '../../types/place.ts';
import { missionPlan, siteYaw, toWorld } from '../sites.ts';
import { film } from '../shot.ts';
import { stepHeight } from './shards.ts';

/** The stone: its radius and depth, the steps it stands on by how far out each ends, how tall one is. Metres. */
export const STONE = Object.freeze({ r: 2.35, deep: 0.62, ends: Object.freeze([4.1, 3.35, 2.6]), rise: 0.27 });
/** Where its tree stands, in the stone's own frame. */
export const TREE = Object.freeze({ x: 4.9, z: -2.6 });
/** The mending, ms from its start: the pieces leave the ground over `lift`, each taking `join`; the gold runs from `gold` to
 *  `full`; the tree comes into leaf at `leaf`. */
export const MEND = Object.freeze({ lift: 1500, join: 1350, gold: 2300, full: 4100, leaf: 3900, over: 6200 });
/** How near a player must be for it to begin, metres; and how far off the stones are drawn. */
const SEE_M = 48, LEVEL_M = 14;

export interface Place { id: string; x: number; y: number; z: number; yaw: number }

const ground = (x: number, z: number) => columnSurface(climateNoise(), x, z).groundY;

/** How far the light of a mending reaches: no monster stays in it. */
const LIGHT_M = 26;

/** What waits in the light of a mending is gone from it. The leader's to call. */
export function clearRound(p: Flat, mobs: MissionDeps<GameState>['mobs'], remove: MissionDeps<GameState>['remove']) {
  for (const e of [...mobs()]) if (!e.mission && !e.isAlly && !e.isNPC && !e.passive && e.health > 0 && Math.hypot(e.position.x - p.x, e.position.z - p.z) < LIGHT_M) remove(e);
}

export function makeMend({ getState, setState, now, mobs, remove }: MissionDeps<GameState>, runs: () => readonly MissionRun[]) {
  let known: { site: unknown; place: Place }[] = [];
  let began: Record<string, number> = {};
  let ready: Record<string, number> = {}; // since when each has been done and unmended with someone by
  let shown = ''; // what the trees and the havens were last told

  const record = () => (getState().missions?.mend ?? {}) as Record<string, unknown>;
  const done = (id: string) => getState().missions?.[id]?.done === true;

  /** The stones of this world, each found once. */
  const places = (): Place[] => {
    known = runs().flatMap((run) => {
      const site = run.site() as Placed & { turn?: number; seal?: Flat } | null, plan = missionPlan(run.id);
      if (!site || !(plan?.seal || site.seal)) return [];
      const was = known.find((k) => k.site === site);
      if (was) return [was];
      // A place with no frame of its own says where in the world its stone is, facing the Hearth as the sites do.
      const frame = { ...site, turn: site.turn ?? 0 };
      const at = plan?.seal ? toWorld(frame, plan.seal.x, plan.seal.z) : site.seal!, yaw = plan?.seal ? siteYaw(frame) : Math.atan2(-at.x, -at.z);
      // Level with the ground's middle height round its steps, whose feet go deep.
      const y = [0, 1, 2, 3, 4, 5].reduce((s, i) => s + ground(at.x + Math.cos(i * 1.047) * 3.4, at.z + Math.sin(i * 1.047) * 3.4), 0) / 6 + 0.3;
      return [{ site, place: { id: run.id, x: at.x, y, z: at.z, yaw } }];
    });
    return known.map((k) => k.place);
  };
  /** A point of a stone's own frame, h over its ground, in the world. */
  const world = (p: Place, x: number, h: number, z: number) => ({ x: p.x + Math.cos(p.yaw) * x + Math.sin(p.yaw) * z, y: p.y + h, z: p.z - Math.sin(p.yaw) * x + Math.cos(p.yaw) * z });

  /** How far the mending of `id` has come, ms: below 0 while it is broken, Infinity once it is long done. */
  const age = (id: string) => (began[id] != null ? now() - began[id] : record()[id] === true ? Infinity : -1);

  /** Whether the player is by the stone, and not in a hall far under it. */
  const by = (p: Place, within: number) => Math.hypot(me().x - p.x, me().z - p.z) < within && Math.abs(me().y - p.y) < LEVEL_M;

  const show = (p: Place) => {
    const top = STONE.ends.length * STONE.rise, mid = top + STONE.r;
    // Never from inside a hillside.
    const eye = (x: number, h: number, z: number) => { const e = world(p, x, h, z); return { ...e, y: Math.max(e.y, ground(e.x, e.z) + 1.5) }; };
    film([
      { from: eye(-4.6, 1.3, 6.6), to: eye(-2.2, 1.7, 7), look: world(p, 0, 1.2, 0), lookTo: world(p, 0, mid - 0.2, 0), ms: 3100 },
      { from: eye(1.4, 1.6, 7.4), to: eye(0.4, 2.6, 10.4), look: world(p, 0.6, mid, 0), lookTo: world(p, 1.8, mid + 0.7, 0), ms: MEND.over - 3100, title: 'mend.done' },
    ]);
    getState().playSpatialSound?.('stoneRoll', [p.x, p.y + 1, p.z], 0.7, 70);
  };

  onAct('missions.mend', (args) => {
    const id = args?.id;
    if (typeof id !== 'string' || !done(id) || record()[id] === true) return;
    setState({ missions: { ...getState().missions, mend: { ...record(), [id]: true } } });
    const p = places().find((k) => k.id === id);
    if (p) clearRound(p, mobs, remove);
  });

  return {
    places, age,
    /** What a monster stands on or is stopped by here (missions.ts stepsAt): asked for every column a crowd looks at. */
    stepsAt(x: number, z: number) {
      for (const { place: p } of known) {
        const dx = x - p.x, dz = z - p.z, r = Math.hypot(dx, dz);
        if (r > STONE.ends[0]) continue;
        const lx = Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz, lz = Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz;
        return Math.abs(lz) < 0.7 && Math.abs(lx) < 2 ? Infinity : p.y + stepHeight(r, STONE.ends, STONE.rise);
      }
      return null;
    },
    /** Where someone who comes to a stone from far off stands, and which way they look, or null for one this world is without. */
    front(id: string) {
      const p = places().find((k) => k.id === id);
      if (!p) return null;
      const { x, z } = world(p, -1.5, 0, 9), to = world(p, 1, 0, 0);
      return { x, y: ground(x, z) + 1.2, z, yaw: Math.atan2(x - to.x, z - to.z) };
    },
    /** Four times a second, on a page nobody looks at too while friends are in: what is worth seeing waits for them to look again. */
    tick() {
      const all = places();
      for (const at of all) {
        if (!done(at.id) || record()[at.id] === true || !by(at, SEE_M) || me().away || getState().missionShot || blockingSurfaceUp(getState()) || getState().isAlive === false) { if (!getState().missionShot) delete ready[at.id]; continue; }
        // A breath after whatever came before: the treasure, or the walk up to it.
        ready[at.id] ??= now();
        if (now() - ready[at.id] < 700) continue;
        if (began[at.id] == null) { began[at.id] = now(); show(at); }
        act('missions.mend', { id: at.id });
      }
      const told = all.map((a) => `${a.id}${done(a.id) ? 1 : 0}${age(a.id) > MEND.leaf ? 1 : 0}${a.x}`).join();
      if (told === shown) return;
      shown = told;
      for (const a of all) {
        const t = world(a, TREE.x, 0, TREE.z), kind = age(a.id) > MEND.leaf ? 'coral' : 'coralbare';
        loadedTrees.set(`mend:${a.id}`, Float32Array.of(t.x, ground(t.x, t.z) - 0.1, t.z, TREE_KIND[kind], 0.3));
      }
      setState({ havens: all.filter((a) => done(a.id)).map(({ x, y, z, yaw }) => ({ x: x + Math.sin(yaw) * 5.5, y, z: z + Math.cos(yaw) * 5.5 })) });
    },
    /** The record moved: a friend's screen shows the mending that the leader's began. */
    changed(before: Record<string, unknown> | undefined) {
      const was = (before?.mend ?? {}) as Record<string, unknown>;
      for (const { place: at } of known) {
        if (record()[at.id] !== true || was[at.id] === true || began[at.id] != null) continue;
        began[at.id] = now();
        if (by(at, SEE_M) && !getState().missionShot && getState().isAlive !== false) show(at);
      }
    },
    reset() {
      for (const k of known) loadedTrees.delete(`mend:${k.place.id}`);
      known = []; began = {}; ready = {}; shown = '';
      if (getState().havens?.length) setState({ havens: [] });
    },
  };
}
export type Mend = ReturnType<typeof makeMend>;
