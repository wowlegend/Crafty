// told.ts: what an island's trial shows and says, for the friends who are up there too. The leader runs the trial (trials.ts) and says four times a
// second what stands on its own screen (store roadTold); every other page draws the ring, the stones and the line from that, and asks the leader
// when its player strikes a stone.
import type { VoiceName } from '../../audio/voiceNames.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Point } from '../../types/place.ts';
import type { Line } from '../../i18n/i18n.ts';
import { act as request } from '../../net/role.ts';
import { SONG, type Isle } from './rules.ts';
import { singerAt } from './shape.ts';
import { RATES, stoneNear, STRUCK_M, USED_M, type Going, type IsleWorld, type Ring } from './trials.ts';
import { bellsTold } from './bells.ts';
import { volleyTold } from './volley.ts';

/** `more` is what the bells and the stone king say of themselves (Going.more). `key` is the run and its island; `ring` where the light stands on the island, how wide, how full, whether anyone is in it, and how near it is to leaping; `rung` the stone that sang last
 *  and how many have. */
export interface RoadTold { readonly key: string; readonly line: Line; readonly n: number | null; readonly share: number | null; readonly ring: readonly [x: number, z: number, r: number, full: number, on: number, trembles?: number] | null; readonly rung: readonly [i: number, count: number] | null; readonly more?: readonly number[] | null }
interface Deps {
  getState(): GameState & { setRoadTold(t: RoadTold | null): void };
  now(): number;
  spot(p: { x: number; z: number }, h?: number): Point | null;
  players(): ReturnType<IsleWorld['players']>;
  sound(name: VoiceName, p: Point, rate?: number, reach?: number): void;
}
const to = (v: number, by: number) => Math.round(v * by) / by;

export function makeTold({ getState, now, spot, players, sound }: Deps) {
  let was = '', ghost: Going | null = null, of = '';
  /** The leader's: what `trial` shows now, or that there is none. */
  function say(trial: Going | null, key = '') {
    let next: RoadTold | null = null;
    if (trial) {
      const v = trial.view(), at = trial.walks?.() ?? null, rung = trial.rung?.() ?? null;
      next = { key, line: v.line, n: v.n ?? null, share: v.share === undefined ? null : to(v.share, 100), ring: at && [to(at.x, 20), to(at.z, 20), at.r, to(at.full, 100), at.on ? 1 : 0, to(at.trembles, 10)], rung, more: trial.more?.() ?? null };
    }
    const text = JSON.stringify(next);
    if (text === was || (!next && !getState().roadTold)) return;
    was = text;
    getState().setRoadTold(next);
  }
  /** Another page's: the trial of `key` on `isle` as the leader tells it. */
  function trial(key: string, isle: Isle): Going | null {
    const t = () => { const at = getState().roadTold; return at?.key === key ? at : null; };
    if (!t()) return null;
    const one = `${key} ${isle.seed}`; // whoever leads again after a load counts their roads from the first
    if (of === one && ghost) return ghost;
    of = one;
    const lit = Array.from({ length: SONG.stones }, () => -Infinity), sings = isle.trial === 'song', ring = { x: 0, z: 0, full: 0, at: 0, trembles: 0 };
    let heard = t()!.rung?.[1] ?? 0;
    const hears = () => { const r = t()?.rung; if (r && r[1] !== heard) { heard = r[1]; lit[r[0]] = now(); const p = spot(singerAt(r[0], SONG.stones), 1.4); if (p) sound('lanternNote', p, RATES[r[0]], 60); } };
    const strike = (i: number) => i >= 0 && request('missions.lanterns.ring', { i });
    const page = { now, getState, players, spot: (p: { x: number; z: number }, h?: number) => spot(p, h) ?? { x: 0, y: 0, z: 0 }, sound }, more = () => t()?.more ?? null;
    return ghost = {
      tick: () => false,
      view: () => { const s = t(); return s ? { line: s.line, ...(s.n !== null && { n: s.n }), ...(s.share !== null && { share: s.share }) } : { line: 'lanterns.lit' }; },
      rings(): readonly Ring[] {
        const s = t()?.ring;
        if (!s) return [];
        // Between two words of the leader it goes on at a walk.
        const k = ring.at ? 1 - Math.exp(-(now() - ring.at) / 180) : 1;
        ring.at = now(); ring.x += (s[0] - ring.x) * k; ring.z += (s[1] - ring.z) * k; ring.full += (s[3] - ring.full) * k;
        const p = spot(ring, 0.1), trembles = s[5] ?? 0;
        if (p && trembles > 0 && !ring.trembles) sound('lanternNote', p, 1.5, 50);
        ring.trembles = trembles;
        return p ? [{ ...p, r: s[2], full: ring.full, on: s[4] > 0, trembles }] : [];
      },
      ...(isle.trial === 'bells' && bellsTold(page, more)), ...(isle.trial === 'volley' && volleyTold(page, more, strike)),
      ...(sings && {
        frame: hears,
        singers: () => lit.map((at, i) => ({ ...spot(singerAt(i, SONG.stones))!, i, lit: Math.max(0, 1 - (now() - at) / 650) })),
        struck: (at, dir) => strike(stoneNear(at, STRUCK_M, dir)),
        ahead: (at, dir) => stoneNear(at, STRUCK_M, dir) >= 0,
        used: (at) => strike(stoneNear(at, USED_M)),
        usable: (at) => (stoneNear(at, USED_M) >= 0 ? 'act.lanterns.stone' : null),
      } satisfies Partial<Going>),
    };
  }
  return { say, trial };
}
