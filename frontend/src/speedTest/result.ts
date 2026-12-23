// result.ts: what a speed test found, what it comes to, and the short text a player copies.
import type { Tier } from '../render/tierGovernor.ts';
import type { Part } from './card.ts';
import type { Device } from './device.ts';
import { FRAME_MS, type Frame } from './frames.ts';

export const SCENES = ['walk', 'fight', 'night', 'again'] as const;
export type SceneId = (typeof SCENES)[number];

/** A scene as it was played. Milliseconds are of one frame; null is what this browser gives no honest number for. */
export interface Scene {
  id: SceneId;
  /** Pictures a second. */
  fps: number;
  /** One picture in a hundred stood longer than this. */
  slow: number;
  /** Pictures that stood over a twentieth of a second. */
  stutters: number;
  /** The game's own code; what the browser does round it (layout, handing the page over); the graphics chip at its fastest. */
  script: number; page: number | null; card: number | null;
  seconds: number;
}
export type Priced = { part: Part | 'finish'; ms: number };
/** Work a millisecond of a fixed task, as the test began and as it ended: a chip that has got hot does less. */
export interface Chips { card: number | null; script: number }

export interface SpeedResult {
  at: string; build: string; device: Device; screen: readonly [w: number, h: number, dpr: number];
  api: string; tier: Tier; canvas: readonly [w: number, h: number]; shaded: readonly [w: number, h: number] | null;
  /** Frames a second the browser gives this page with nothing to do, and the most the game takes of them. */
  beat: number | null; cap: number;
  /** The step this browser's clock counts in, ms. */
  clock: number;
  scenes: Scene[]; parts: Priced[]; tiers: { tier: Tier; card: number }[];
  chips: Chips[]; minutes: number;
  /** Where it was stopped, if it was. */
  stoppedAt?: string;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const at = (sorted: readonly number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/** PURE. A scene's pictures as the numbers they are read by. The means are of all: in a browser whose clock counts whole
 *  milliseconds one frame's time is a guess, and seven hundred of them are not. */
export function sceneOf(id: SceneId, frames: readonly Frame[], card: number | null): Scene | null {
  if (frames.length < 5) return null;
  const gaps = frames.map((f) => f.gap).toSorted((a, b) => a - b), total = gaps.reduce((a, b) => a + b, 0);
  return {
    id, fps: r1((frames.length * 1000) / total), slow: r1(at(gaps, 0.99)), stutters: gaps.filter((g) => g > 50).length,
    script: r1(mean(frames.map((f) => f.script))), page: r1(mean(frames.map((f) => f.page))), card: card === null ? null : r1(card), seconds: r1(total / 1000),
  };
}

/** PURE. The part of a sixtieth of a second that is left when the busier of the two, script or graphics chip, is done, 0 to 1.
 *  Null where the chip could not be asked. */
export const spare = (s: Pick<Scene, 'script' | 'page' | 'card'>) => (s.card === null ? null : Math.max(0, 1 - Math.max(s.script + (s.page ?? 0), s.card) / FRAME_MS));

export type Limit = 'card' | 'script' | 'beat' | 'other';
/** PURE. What keeps a scene under the rate it could have, or null where nothing does. */
export function limitOf(s: Scene, { beat, cap }: Pick<SpeedResult, 'beat' | 'cap'>): Limit | null {
  const could = Math.min(cap || Infinity, beat ?? Infinity);
  if (cap && beat !== null && beat < cap * 0.8 && s.fps > beat * 0.93) return 'beat';
  if (s.fps > Math.min(60, could) * 0.95) return null;
  const script = s.script + (s.page ?? 0), full = 0.85 * FRAME_MS;
  if (s.card !== null && s.card >= full && s.card >= script) return 'card';
  if (script >= full) return 'script';
  return 'other';
}

/** PURE. The scene that ran worst. */
export const hardest = (r: Pick<SpeedResult, 'scenes'>): Scene | null => r.scenes.toSorted((a, b) => a.fps - b.fps || (spare(a) ?? 1) - (spare(b) ?? 1))[0] ?? null;

/** PURE. How much slower the end was than the start, as a share: by the walk played twice, and by the chips' own fixed task. */
export function slowed(r: Pick<SpeedResult, 'scenes' | 'chips'>) {
  const [first, last] = ['walk', 'again'].map((id) => r.scenes.find((s) => s.id === id)), [cold, warm] = [r.chips[0], r.chips.at(-1)];
  const lost = (from?: number | null, to?: number | null) => (from && to ? 1 - to / from : null);
  return { walk: lost(first?.fps, last?.fps), card: r.chips.length > 1 ? lost(cold.card, warm!.card) : null, script: r.chips.length > 1 ? lost(cold.script, warm!.script) : null };
}

const pct = (v: number | null) => (v === null ? '?' : `${Math.round(v * 100)}%`), ms = (v: number | null) => (v === null ? '?' : String(v));
/** What a cost must be before it is more than the clock's own unsureness. */
const SEEN = 0.2;

/** PURE. The result as short text, the same in every language, for whoever works on the game. */
export function asText(r: SpeedResult): string {
  const s = slowed(r), minus = (v: number | null) => (v === null ? '?' : `${v > 0 ? '-' : '+'}${Math.abs(Math.round(v * 100))}%`);
  const missing = [
    ...(r.scenes.some((x) => x.card === null) ? ['graphics time (no WebGPU)'] : []),
    ...(/^(iPhone|iPad)$/.test(r.device.name) ? ['model and system version (hidden by the browser)'] : []),
    'heat and battery (no browser tells them)',
  ];
  return [
    `Crafty speed test, ${r.at}, build ${r.build}`,
    `${r.device.name}, ${r.device.browser}, ${r.api}, screen ${r.screen[0]}x${r.screen[1]} at ${r.screen[2]}`,
    `picture ${r.tier}, canvas ${r.canvas.join('x')}${r.shaded ? `, world ${r.shaded.join('x')}` : ''}, browser gives ${r.beat ?? '?'}/s, cap ${r.cap || 'none'}, clock step ${r.clock} ms`,
    'scene: fps | slowest 1% ms | stutters | script ms + page ms | graphics ms | spare at 60 | held back by',
    ...r.scenes.map((x) => `${x.id}: ${x.fps} | ${x.slow} | ${x.stutters} | ${x.script} + ${ms(x.page)} | ${ms(x.card)} | ${pct(spare(x))} | ${limitOf(x, r) ?? 'nothing'}`),
    ...(r.parts.length ? [`graphics ms by part, walk: ${r.parts.map((p) => `${p.part} ${p.ms < SEEN ? `<${SEEN}` : r1(p.ms)}`).join(', ')}`] : []),
    ...(r.tiers.length ? [`graphics ms by picture setting, walk: ${r.tiers.map((t) => `${t.tier} ${r1(t.card)}`).join(', ')}`] : []),
    `end against start, ${r1(r.minutes)} min: walk ${minus(s.walk)}, graphics chip ${minus(s.card)}, script ${minus(s.script)}${r.chips[0]?.card ? `, chip score ${r1(r.chips[0].card)}` : ''}`,
    ...(r.stoppedAt ? [`stopped at: ${r.stoppedAt}`] : []),
    `not measured: ${missing.join('; ')}`,
  ].join('\n');
}
