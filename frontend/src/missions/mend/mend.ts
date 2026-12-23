// mend.ts: the world was broken, and every mission mends its own place. By each stands a great round stone in pieces, a bare
// tree beside it. Once the mission is done the pieces rise and join, gold runs through the cracks, and the tree comes into
// coral leaf. What stands there after is a haven: no monster comes up near it and a fall rises at it (game/lights.ts).
//
// The mending waits for someone to see it: a mission can end far from its place (the pup's does, at the Hearth), and a
// world from before this has missions already done. Which are mended is the world's: the missions' records' `mend`.
import { act, leadsWorld, onAct } from '../../net/role.js';
import { me } from '../../net/players.js';
import { climateNoise } from '../../world/climate.js';
import { columnSurface } from '../../world/columnSurface.js';
import { loadedTrees } from '../../world/loadedTrees.js';
import { TREE_KIND } from '../../world/treeKinds.js';
import { blockingSurfaceUp } from '../../input/inputLive.js';
import type { GameState } from '../../store/gameState.ts';
import type { MissionDeps, MissionRun } from '../types.ts';
import { missionPlan, siteYaw, toWorld } from '../sites.js';
import { film } from '../shot.ts';

/** The stone: its radius and depth, the steps it stands on by how far out each ends, how tall one is. Metres. */
export const STONE = Object.freeze({ r: 2.35, deep: 0.62, ends: Object.freeze([4.1, 3.35, 2.6]), rise: 0.27 });
/** Where its tree stands, in the stone's own frame. */
export const TREE = Object.freeze({ x: 4.9, z: -2.6 });
/** The mending, ms from its start: the pieces leave the ground over `lift`, each taking `join`; the gold runs from `gold` to
 *  `full`; the tree comes into leaf at `leaf`. */
export const MEND = Object.freeze({ lift: 1500, join: 1350, gold: 2300, full: 4100, leaf: 3900, over: 6200 });
/** How near a player must be for it to begin, metres; and how far off the stones are drawn. */
const SEE_M = 48;

export interface Place { id: string; x: number; y: number; z: number; yaw: number }

const ground = (x: number, z: number) => columnSurface(climateNoise(), x, z).groundY;

interface Foe { id: number; mission?: string; isAlly?: boolean; isNPC?: boolean; passive?: boolean; isBoss?: boolean; health: number; position: { x: number; z: number } }
/** How far the light of a mending reaches: no monster stays in it. */
const LIGHT_M = 26;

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
      const site = run.site?.() as { x: number; z: number; turn?: number; seal?: { x: number; z: number } } | null | undefined, plan = missionPlan(run.id);
      if (!site || !(plan?.seal || site.seal)) return [];
      const was = known.find((k) => k.site === site);
      if (was) return [was];
      // A place with no frame of its own says where in the world its stone is, facing the Hearth as the sites do.
      const at = plan?.seal ? toWorld(site, plan.seal.x, plan.seal.z) : site.seal!, yaw = plan?.seal ? siteYaw(site) : Math.atan2(-at.x, -at.z);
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

  const begin = (p: Place) => {
    began[p.id] = now();
    if (leadsWorld()) for (const e of [...(mobs as () => Foe[])()]) if (!e.mission && !e.isAlly && !e.isNPC && !e.passive && !e.isBoss && e.health > 0 && Math.hypot(e.position.x - p.x, e.position.z - p.z) < LIGHT_M) (remove as (e: Foe) => void)(e);
    const top = STONE.ends.length * STONE.rise, mid = top + STONE.r;
    film([
      { from: world(p, -4.6, 1.3, 6.6), to: world(p, -2.2, 1.7, 7), look: world(p, 0, 1.2, 0), lookTo: world(p, 0, mid - 0.2, 0), ms: 3100 },
      { from: world(p, 1.4, 1.6, 7.4), to: world(p, 0.4, 2.6, 10.4), look: world(p, 0.6, mid, 0), lookTo: world(p, 1.8, mid + 0.7, 0), ms: MEND.over - 3100, title: 'mend.done' },
    ]);
    getState().playSpatialSound?.('stoneRoll', [p.x, p.y + 1, p.z], 0.7, 70);
  };

  onAct('missions.mend', (args) => {
    const id = args?.id;
    if (typeof id === 'string' && done(id) && record()[id] !== true) setState({ missions: { ...getState().missions, mend: { ...record(), [id]: true } } });
  });

  return {
    places, age,
    /** Four times a second. */
    tick() {
      const all = places(), p = me();
      for (const at of all) {
        const near = Math.hypot(p.x - at.x, p.z - at.z) < SEE_M;
        if (!done(at.id) || record()[at.id] === true || !near || getState().missionShot || blockingSurfaceUp(getState()) || getState().isAlive === false) { if (!getState().missionShot) delete ready[at.id]; continue; }
        // A breath after whatever came before: the treasure, or the walk up to it.
        ready[at.id] ??= now();
        if (now() - ready[at.id] < 700) continue;
        if (began[at.id] == null) begin(at);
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
      for (const at of known.map((k) => k.place)) if (record()[at.id] === true && was[at.id] !== true && began[at.id] == null && Math.hypot(me().x - at.x, me().z - at.z) < SEE_M) begin(at);
    },
    reset() {
      for (const k of known) loadedTrees.delete(`mend:${k.place.id}`);
      known = []; began = {}; ready = {}; shown = '';
      if (getState().havens?.length) setState({ havens: [] });
    },
  };
}
export type Mend = ReturnType<typeof makeMend>;
