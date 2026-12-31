import { Object3D, Mesh, Scene } from 'three';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { borrow, borrowStorage } from './borrowed.ts';
import { PARTS, perFrame, without } from './card.ts';
import { deviceOf } from './device.ts';
import { FRAME_MS, pictures, watchFrames, type Frame } from './frames.ts';
import { asText, limitOf, sceneOf, slowed, spare, type SpeedResult } from './result.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { writeWorld, type WorldSave } from '../game/worldSaves.ts';
import { arriveWithHero, lookUp, syncNow, useKeptHero } from '../net/keptHero.ts';

const many = (n: number, f: Partial<Frame> = {}): Frame[] => Array.from({ length: n }, () => ({ gap: FRAME_MS, script: 4, page: 1, ...f }));
const result = (r: Partial<SpeedResult>): SpeedResult => ({
  at: '2026-12-23 12:00', build: 'abc', device: { name: 'iPhone', browser: 'Safari 26.3' }, screen: [956, 440, 3], api: 'WebGPU (apple)', tier: 'med', canvas: [1792, 825], shaded: [1195, 550],
  beat: 60, cap: 60, clock: 1, opening: null, noCard: null, scenes: [], parts: [], whole: null, tiers: [], lost: [], chips: [], sends: null, minutes: 2, ...r,
});

describe('the pictures a screen showed', () => {
  it('one stands through the ticks the game drew nothing on, and what they cost is its own', () => {
    const tick = (drew: boolean) => ({ drew, gap: 8, script: drew ? 5 : 1, page: 1 });
    // A screen of 120 under the cap of 60; the tick before the first picture belongs to one nobody timed.
    expect(pictures([tick(false), tick(true), tick(false), tick(true), tick(false)])).toEqual([{ gap: 16, script: 6, page: 1 }, { gap: 16, script: 6, page: 1 }]);
  });

  /** A page whose clock and frames are moved by hand. */
  function page() {
    let now = 1000, next: FrameRequestCallback[] = [];
    const p = { performance: { now: () => now }, requestAnimationFrame: (cb: FrameRequestCallback) => next.push(cb), cancelAnimationFrame(id: number) { next[id - 1] = () => {}; }, setTimeout };
    return { p: p as unknown as Window & typeof globalThis, tick(ms = 16) { now += ms; const run = next; next = []; for (const cb of run) cb(now); }, spend(ms: number) { now += ms; } };
  }
  it('held still nothing of the game runs, and its clock never runs back after it was stepped on by hand', () => {
    const { p, tick, spend } = page(), frames = watchFrames(p), seen: number[] = [];
    const loop = (at: number) => { seen.push(at); p.requestAnimationFrame(loop); };
    p.requestAnimationFrame(loop);
    tick();
    frames.hold();
    tick(); tick();
    expect(seen).toHaveLength(1);
    // What it asked for before the hold it can still call off by the number it was given.
    const gone = p.requestAnimationFrame(() => { throw new Error('called off, and ran'); });
    const stepped: number[] = [];
    frames.step(12, (at) => { stepped.push(at); expect(p.performance.now()).toBe(at); spend(1); });
    expect(stepped.map((at, i) => at - (stepped[i - 1] ?? at - FRAME_MS)).every((d) => Math.abs(d - FRAME_MS) < 1e-9)).toBe(true);
    frames.go();
    p.cancelAnimationFrame(gone);
    tick();
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBeGreaterThan(stepped.at(-1)!);
    expect(p.performance.now()).toBeGreaterThanOrEqual(stepped.at(-1)!);
  });
});

describe('what a scene comes to', () => {
  it('says how far its own parts lay apart, not one number', () => {
    const s = sceneOf('night', [...many(300), ...many(100, { gap: 50, script: 20 })], { card: 6.04, range: [5.9, 8.22], code: 3 })!;
    expect(s.range.fps[0]).toBe(20);
    expect(s.range.fps[1]).toBe(60);
    expect(s.range.script).toEqual([4, 20]);
    expect(s).toMatchObject({ fps: 40, card: 6, slow: 50, stutters: 0, range: { card: [5.9, 8.2] } });
  });
  it('names what holds it back: the busier of the two, the browser itself, or neither', () => {
    const at = (gap: number, script: number, card: number | null) => sceneOf('walk', many(100, { gap, script, page: 0 }), card === null ? null : { card, range: [card, card], code: script })!;
    const here = { beat: 60, cap: 60 };
    expect(limitOf(at(FRAME_MS, 5, 5), here)).toBe(null);
    expect(limitOf(at(25, 5, 22), here)).toBe('card');
    expect(limitOf(at(25, 22, 5), here)).toBe('script');
    expect(limitOf(at(25, 5, 5), here)).toBe('other');
    expect(limitOf(at(25, 5, null), here)).toBe('other');
    expect(limitOf(at(33.3, 5, 5), { beat: 30, cap: 60 })).toBe('beat'); // Low Power Mode
    expect(limitOf(at(33.3, 22, 5), { beat: 15, cap: 60 })).toBe('script'); // it stumbled while it was asked
  });
  it('gives no share to spare where the chip could not be asked', () => {
    expect(spare({ script: 5, page: 1, card: null })).toBe(null);
    expect(spare({ script: 5, page: 0, card: FRAME_MS / 2 })).toBeCloseTo(0.5);
  });
  it('calls a device slower at the end only when the two walks can be told apart', () => {
    const walk = (id: 'walk' | 'again', gaps: number[]) => sceneOf(id, gaps.flatMap((gap) => many(50, { gap })), null)!;
    expect(slowed(result({ scenes: [walk('walk', [17, 25, 17, 25]), walk('again', [20, 26, 26, 26])] })).walk).toBe(0);
    expect(slowed(result({ scenes: [walk('walk', [17, 17, 17, 17]), walk('again', [34, 34, 34, 34])] })).walk).toBeCloseTo(0.5, 2);
  });
  it('the text to paste says what was lost, what gave up and what was not measured', () => {
    const text = asText(result({ scenes: [sceneOf('walk', many(100), null)!], lost: ['fight'], tiers: [{ tier: 'high', card: null }], stoppedAt: 'night' }));
    for (const said of ['graphics lost 1x: fight', 'high lost the graphics', 'stopped at: night', 'graphics time (no WebGPU)', 'heat and battery']) expect(text).toContain(said);
  });
});

describe('a part of the picture is taken off', () => {
  it('with what stands in it, and all of it comes back, what was named twice over too', () => {
    const named = (name: string, ...inside: Object3D[]) => { const o = new Mesh(); o.name = name; if (inside.length) o.add(...inside); return o; };
    const leaves = named(''), trees = named('trees', leaves), forest = named('forest', trees), land = named('land'), scene = new Scene().add(forest, land);
    const put = without(scene, 'trees');
    expect([forest, trees, leaves, land].map((o) => o.layers.mask)).toEqual([0, 0, 0, 1]);
    put();
    expect([forest, trees, leaves].map((o) => o.layers.mask)).toEqual([1, 1, 1]);
  });
  it('and what nobody put in a part is in the last one, so that no cost goes untold', () => {
    const named = (name: string) => Object.assign(new Mesh(), { name }), sky = named('sky'), land = named('land'), unheard = named('something new'), nameless = named(''), mob = Object.assign(new Object3D(), { name: 'mob' });
    mob.add(named(''));
    const scene = new Scene().add(sky, land, unheard, nameless, mob), all = [sky, land, unheard, nameless, mob.children[0]];
    // As scripts/perf/play-perf.mjs hands it to a page: its own words, and the table beside it.
    const sent = new Function(`return ${without}`)() as typeof without, put = sent(scene, 'rest', PARTS);
    expect(all.map((o) => o.layers.mask)).toEqual([0, 1, 0, 0, 1]);
    put();
    expect(all.map((o) => o.layers.mask)).toEqual([1, 1, 1, 1, 1]);
  });
  it('the village\'s child, cat and hens are creatures, though its houses go by the same first word', () => {
    const of = (name: string) => Object.entries(PARTS).filter(([, by]) => by instanceof RegExp && by.test(name)).map(([part]) => part);
    expect(['village-child', 'village-cat', 'village-hen', 'village-lodge', 'village-cabin', 'village-ways'].map(of)).toEqual([['creatures'], ['creatures'], ['creatures'], ['buildings'], ['buildings'], ['buildings']]);
  });
  it('no shadow is drawn while they are off, a cascade\'s neither, which is no light of three\'s', () => {
    const cascade = Object.assign(new Object3D(), { shadow: { needsUpdate: false } }), scene = new Scene().add(cascade), put = without(scene, 'shadows');
    cascade.shadow.needsUpdate = true;
    expect(cascade.shadow.needsUpdate).toBe(false);
    put();
    cascade.shadow.needsUpdate = true;
    expect(cascade.shadow.needsUpdate).toBe(true);
  });
});

it('the test reads the player\'s settings, never a world, and nothing it writes reaches the browser', () => {
  const real: Record<string, string> = { crafty_settings: 'loud', crafty_world_1: 'mine', crafty_active_world: '1', 'crafty.boot.note': '{}' };
  const s = borrow({ getItem: (k) => real[k] ?? null }, { crafty_onboarded: '1' });
  expect(Object.keys(real).map((k) => s.getItem(k))).toEqual(['loud', null, null, null]);
  s.setItem('crafty_settings', 'quiet');
  s.removeItem('crafty_onboarded');
  expect([s.getItem('crafty_settings'), s.getItem('crafty_onboarded'), real.crafty_settings]).toEqual(['quiet', null, 'loud']);
});

it('the worlds that are kept for all of a player\'s devices are not told as deleted, though the test sees none of them', async () => {
  const kept = new Map<string, string>(), asked: string[] = [];
  let server = { rev: 0, body: '' }, clock = 1e12;
  onTestFinished(() => { vi.unstubAllGlobals(); });
  vi.stubGlobal('localStorage', { get length() { return kept.size; }, key: (i: number) => [...kept.keys()][i] ?? null, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } });
  vi.stubGlobal('sessionStorage', localStorage);
  vi.stubGlobal('location', { href: 'https://crafty.test/?speed' });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, cookie: '' });
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => {
    const { op, body: code } = JSON.parse(body) as { op: string; body: string };
    asked.push(op);
    if (op === 'save') server = { rev: server.rev + 1, body: code };
    return Response.json(op === 'about' ? { signedIn: true, mark: 'one', rev: server.rev, at: 1 } : op === 'load' ? { save: server.rev ? { ...server, at: 1 } : null } : { ok: true, rev: server.rev, at: 1 });
  });
  const play = (id: string) => { const saved_at = new Date(clock += 1000).toISOString(); writeWorld(id, { name: id, saved_at, is_owner: true }, { version: 1, saved_at, progression: { level: 3, totalXP: 10 } } as unknown as WorldSave); };
  play('a'); play('b');
  await arriveWithHero(); await syncNow();
  expect(asked.splice(0), 'SETUP: the worlds went to the server').toContain('save');
  borrowStorage(globalThis as unknown as Window);
  play('its own');
  useGameStore.setState({ gameStarted: true, _sessionWorldId: 'its own' });
  await lookUp(); // as the Worlds page does
  await syncNow().catch(() => {});
  expect(asked).toEqual([]);
  expect(useKeptHero.getState().state, 'and the Worlds page offers none').toBe('none');
});

it('an iPad that says it is a Mac is told by its touch points', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Safari/605.1.15';
  expect(deviceOf({ userAgent: mac, touchPoints: 5 }).name).toBe('iPad');
  expect(deviceOf({ userAgent: mac, touchPoints: 0 })).toEqual({ name: 'Mac', browser: 'Safari 26.3' });
});

describe('what one frame costs the graphics chip', () => {
  it('is the quickest of thirteen less the quickest of one, whatever held the others up', () => {
    expect(perFrame([9, 40, 3], [27, 90, 75], 12)).toEqual({ card: 2, range: [2, 7.25] });
  });
  it('is not nothing where the single frame was held up each time: it is not known', () => {
    expect(perFrame([40, 55], [31, 80], 12)).toBe(null);
    const text = asText(result({ scenes: [sceneOf('walk', many(100), { card: null, range: null, code: 3 })!], sends: 30 }));
    expect(text).toContain('graphics time (the chip was busy with something else)');
  });
});
