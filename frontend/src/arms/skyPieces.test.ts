import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PUFF, thick } from '../render/hazardPuffMaterial.ts';
import type { sky } from './cataclysm.ts';
import { makeSkyPieces } from './skyPieces.ts';

type Called = (typeof sky)[number];
const FRAME = 16, LASTS = { burning: 620, conductive: 5200, resonant: 2300, frozen: 0 } as const;
const camera = new THREE.PerspectiveCamera(), CLOUD = thick(0.97);

/** Plays `secs` of what is called at its `at`, as arms/cataclysm.ts steps it, and says what was lit. */
function play(called: readonly Partial<Called>[], secs: number, groundAt: ((x: number, z: number) => number | null) | null = () => 0) {
  const pieces = makeSkyPieces(), all = called.map((c) => ({ x: 0, y: 0, z: 0, u: 0, next: 0, ...c }) as Called), sky: Called[] = [], flames: { at: number; size: number }[] = [], clouds: number[] = [], pits: number[] = [];
  const spark = pieces.fire.spark;
  let now = 0;
  pieces.fire.spark = function (this: typeof pieces.fire, ...a: Parameters<typeof spark>) { if ((a[8] ?? 'flame') === 'flame') flames.push({ at: now, size: a[6] }); return spark.apply(this, a); };
  for (; now < secs * 1000; now += FRAME) {
    vi.advanceTimersByTime(FRAME);
    sky.length = 0;
    for (const c of all) if (now >= c.at && now - c.at < LASTS[c.kind] + FRAME) { c.u = Math.min(1, (now - c.at) / LASTS[c.kind]); if (c.u < 1) sky.push(c); }
    pieces.fire.clock += FRAME / 1000;
    pieces.step(sky, now, FRAME / 1000, camera, groundAt);
    const { aLook, aFrom } = pieces.fire.attr;
    let n = 0;
    for (let i = 0; i < pieces.fire.count; i++) if (Math.abs(aLook.array[i * 4]! - CLOUD) < 1e-5 && pieces.fire.clock - aFrom.array[i * 4 + 3]! < 5) n++;
    clouds.push(n);
    pits.push(pieces.root.children.filter((o) => o.visible && 'hot' in o.userData).length);
  }
  return { flames, clouds, pits };
}
beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => { vi.useRealTimers(); });

it('each of two storms hangs its own cloud once, and a hole called under it takes nothing of it', () => {
  expect(PUFF.matter).toBeLessThan(CLOUD);
  const { clouds } = play([{ kind: 'conductive', at: 0 }, { kind: 'conductive', at: 500, x: 5 }, { kind: 'resonant', at: 1000 }], 4);
  expect(clouds.at(-1)).toBe(116);
});

it('a cloud lights up no oftener than anything else may, whoever called it', () => {
  for (const theirs of [undefined, 2] as const) {
    const at = play([{ kind: 'conductive', at: 0, ...(theirs && { theirs: theirs as never }) }], 5).flames.map((f) => f.at), lights = at.filter((t, i) => t !== at[i - 1]);
    expect(lights.length).toBeGreaterThan(2);
    for (const [i, t] of lights.entries()) expect(t - (lights[i - 1] ?? -1000)).toBeGreaterThanOrEqual(420);
  }
});

it('each of three rocks that come down one upon the other bursts and leaves a pit, but for one met in the air', () => {
  const rocks = [0, 500, 1000].map((at, i) => ({ kind: 'burning' as const, at, x: i * 6 }));
  expect(Math.max(...play(rocks, 2).pits)).toBe(3);
  expect(Math.max(...play(rocks.map((c) => ({ ...c, y: 12 })), 2).pits)).toBe(0);
});
