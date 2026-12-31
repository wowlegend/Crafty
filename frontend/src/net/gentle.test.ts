// What other players' pages may do to this player's eyes and ears, whoever they are: flashes that follow each other set off fits.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flights as armsFlights, pictures as armsPictures, resetArms, stepArms } from '../arms/armsWorld.ts';
import { sky, stepCataclysms, resetCataclysms } from '../arms/cataclysm.ts';
import { FriendFight, onFriendBlow } from '../fight/friendFight.ts';
import { tickWorldClock } from '../game/worldClock.ts';
import { holes, pillars, stepFields } from '../powers/fields.ts';
import { forget, shows, theirs } from '../powers/mirror.ts';
import { NOTE } from '../powers/notes.ts';
import { clearSpells, stepFlights, stepPatches } from '../powers/spells.ts';
import { clearStage, flights, patches, pictures, runDue } from '../powers/stage.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { setFriends } from './players.ts';

const was = useGameStore.getState();
let tests = 0, flashes: number[] = [], shakes = 0, sounds = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(60000 * (tests += 1)); // each later than the last: what was let through is kept by the clock
  flashes = []; shakes = sounds = 0;
  useGameStore.setState({ isAlive: true, gameCamera: null, playerPosition: { x: 0, y: 1.6, z: 0 }, getMobFloor: () => 0,
    triggerCameraShake: () => { shakes += 1; }, triggerBloomSpike: () => { flashes.push(performance.now()); }, playSpatialSound: () => { sounds += 1; } } as never);
  setFriends([2, 3, 4].map((id) => ({ id, self: false, x: 1, y: 1.6, z: 0, yaw: 0, pitch: 0, alive: true })));
});
afterEach(() => { clearSpells(); forget(); clearStage(); resetArms(); resetCataclysms(); setFriends([], 0); useGameStore.setState(was); vi.useRealTimers(); });

/** `ms` in which three pages each say `notes` twenty times a second; `lit` is asked each frame how much of theirs is alight. */
function storm(ms: number, notes: (i: number) => number[][], lit: () => unknown = () => pictures.length) {
  let begun = 0, on = false;
  for (let t = 0, i = 0; t < ms; t += 25, i++) {
    vi.advanceTimersByTime(25);
    if (i % 2 === 0) for (const id of [2, 3, 4]) shows(id, { o: [0, 1, 0], a: notes(i) });
    for (const p of [pictures, armsPictures]) for (let j = p.length - 1; j >= 0; j--) if (performance.now() - p[j].at > p[j].life) p.splice(j, 1);
    stepFlights(0.025); stepArms(0.025, { x: 0, y: 1.6, z: 0 }); stepFields(0.025); stepPatches(); stepCataclysms(0.025); runDue();
    const now = !!lit();
    if (now && !on) begun += 1;
    on = now;
  }
  return begun;
}

it('bursts and blows of other pages flash and shake the view less than three times a second, and do not roar without end', () => {
  storm(4000, () => Array.from({ length: 10 }, (_, k) => [k % 2 ? NOTE.goesOff : NOTE.pounds, k % 2 ? 0 : 5, 0, 0, 0, 30]));
  expect(flashes.length).toBeGreaterThan(4);
  expect(flashes.length / 4).toBeLessThan(3);
  expect(shakes / 4).toBeLessThan(3);
  expect(sounds / 4).toBeLessThan(30);
});

const PICTURES: [string, number[], (() => unknown)?][] = [
  ['a flash', [NOTE.picture, 2, 0, 0, 0, 0, 5, 160]],
  ['a bolt', [NOTE.picture, 0, 2, 0, 50, 0, 5, 160, 0, -50, 0]],
  ['a burst', [NOTE.picture, 3, 2, 0, 0, 0, 5, 160]],
  ['a nova', [NOTE.arms, 1, 0, 0, 0, 5, 160, 0xffffff, 0, 0, 0, 0], () => armsPictures.length],
  ['a ball at the head', [NOTE.flight, 0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 60, 0], () => flights.some((f) => f.shown) || pictures.length],
  ['a wave', [NOTE.thrown, 1, 0, 0, 0, 100, 0, 80, 800, 60, 0], () => armsFlights.some((f) => f.shown)],
];
it.each(PICTURES)('%s that other pages show again and again lights up less than three times a second', (_name, note, lit) => {
  const n = storm(4000, () => [note], lit);
  expect(n).toBeGreaterThan(0);
  expect(n / 4).toBeLessThan(3);
});

const STANDING: [string, (x: number) => number[], { x: number; z: number }[]][] = [
  ['a pillar', (x) => [NOTE.pillar, 0, x, 0, 0, 0, 1], pillars],
  ['a black hole', (x) => [NOTE.hole, x, 0, 0, 30, 0, 1], holes],
  ['a patch of fire', (x) => [NOTE.patch, 0, x, 0, 0, 60, 0], patches],
];
it.each(STANDING)('%s that they stand up and take away again stands a second each time', (_name, note, all) => {
  const n = storm(6000, (i) => [note(i % 4 ? 900 : 0)], () => all.some((p) => Math.hypot(p.x, p.z) < 5));
  expect(n).toBeGreaterThan(0);
  expect(n / 6).toBeLessThan(1);
});

it('what is called down on a place comes twice a second at most, whoever calls', () => {
  let calls = 0, seen = new Set<object>();
  storm(4000, () => [[NOTE.sky, 0, 0, 0, 0]], () => { for (const c of sky) if (!seen.has(c)) { seen.add(c); calls += 1; } });
  expect(calls).toBeGreaterThan(1);
  expect(calls / 4).toBeLessThanOrEqual(2.25);
});

it('what they hold and put away without end does not flicker, and the last word stands', () => {
  let turns = 0, on = false;
  storm(3000, (i) => [i % 4 ? [NOTE.held, 0] : [NOTE.held, 1, 1, 0, 0]], () => { const now = !!theirs.get(2)?.held; if (now !== on) turns += 1; on = now; });
  expect(turns / 2 / 3).toBeLessThan(3);
  shows(2, { o: [0, 1, 0], a: [[NOTE.held, 1, 1, 0, 0]] });
  shows(2, { o: [0, 1, 0], a: [[NOTE.held, 3, 1, 0, 0]] });
  vi.advanceTimersByTime(400);
  runDue();
  expect(theirs.get(2)?.held?.el).toBe('storm');
});

it('two notes in one breath, the second of them nonsense, throw nothing out of the frame in which it has its turn', () => {
  const failed = vi.spyOn(console, 'error').mockImplementation(() => {});
  shows(2, { o: [5000, 1, 0], a: [NOTE.held, NOTE.worn, NOTE.great, NOTE.lit, NOTE.blades, NOTE.bonds].flatMap((kind) => [[kind, 0], [kind, 99, 99, 0, 99, 99]]) });
  vi.advanceTimersByTime(400);
  tickWorldClock();
  expect(runDue).not.toThrow();
  expect(failed).not.toHaveBeenCalled();
  failed.mockRestore();
});

it('what a friend puts away is put away here too, though a blow of the player\'s own held the world still meanwhile', () => {
  const held = (n: number[]) => { shows(2, { o: [0, 1, 0], a: [n] }); }, pass = (ms: number) => { for (let t = 0; t < ms; t += 20) { vi.advanceTimersByTime(20); tickWorldClock(); runDue(); } };
  useGameStore.setState({ gameStarted: true });
  pass(20);
  held([NOTE.held, 1, 0, 0, 0]);
  pass(100);
  held([NOTE.held, 2, 0, 0, 0]);
  pass(60);
  useGameStore.getState().triggerHitstop(120);
  pass(220);
  held([NOTE.held, 0]);
  pass(1000);
  expect(theirs.get(2)?.held).toBe(null);
});

it('two friends who call something down in the same moment both have it, one after the other', () => {
  tickWorldClock();
  for (const id of [2, 3]) shows(id, { o: [0, 1, 0], a: [[NOTE.sky, 2, 500 * id, 0, 0]] });
  expect(sky.map((c) => c.theirs)).toEqual([2]);
  vi.advanceTimersByTime(520);
  tickWorldClock();
  runDue();
  expect(sky.map((c) => c.theirs)).toEqual([2, 3]);
});

it('one friend\'s spell is seen whole: all that bursts in one moment, and the next blow half a second on', () => {
  const ball = [[NOTE.picture, 3, 0, 0, 0, -80, 52, 29], [NOTE.picture, 1, 0, 0, 0, -80, 42, 29], [NOTE.picture, 2, 0, 0, 0, -80, 13, 18], [NOTE.goesOff, 0, 0, 0, -80, 20]];
  for (let i = 0; i < 4; i++) {
    shows(2, { o: [0, 1, 0], a: ball });
    expect([pictures.length, flashes.length, shakes]).toEqual([3 * (i + 1), i + 1, i + 1]);
    vi.advanceTimersByTime(500);
  }
});

it('a page that begins a move ten times a second shows its blade four times', () => {
  const f = new FriendFight(2), blow = { live: [], end: 900, id: 'x', clip: 'x' };
  f.kit = { style: 'sword', moves: new Proxy({}, { get: () => blow }) } as never;
  const off = onFriendBlow(() => {});
  let begun = 0, n = -1;
  for (let i = 0; i < 60; i++) { vi.advanceTimersByTime(50); const s = f.step({ act: 1, acts: Math.floor(i / 2), actMs: 0 }, { x: 0, y: 0, z: 0 }, 0, false); if (s && s.n !== n) { n = s.n; begun += 1; } f.rest(); }
  off();
  expect(begun / 3).toBeGreaterThan(3);
  expect(begun / 3).toBeLessThanOrEqual(4.4);
});
