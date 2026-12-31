import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { Mob } from '../ecs/entity.ts';
import { ecs, mobsQuery } from '../ecs/world.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { deeds as feet } from '../game/playerDeeds.ts';
import { tickWorldClock, worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { WONDERS, WONDER_MOST, type Wonder, type WonderNews } from '../game/wonders.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { dropCarry } from './carry.ts';
import { eye } from './eye.ts';
import { WONDER_DEEDS, clearLeft, left, stepLeft } from './wonders.ts';
import { clearStage, flights, pictures, runDue } from './stage.ts';
import type { Blow } from './runes/kit.ts';
import { chestSource, finds, watchFinds } from './finds.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { NO_WONDERS } from '../game/wonders.ts';


const at = { x: 3, y: 20.5, z: 14 };
const pass = (seconds: number, w?: Wonder, n = 1) => { for (let t = 0; t < seconds; t += 0.05) { vi.advanceTimersByTime(50); tickWorldClock(); if (w) WONDER_DEEDS[w].step?.(0.05, n); stepLeft(0.05); runDue(); } };
const blow = (more: Partial<Blow>) => ({ heavy: false, finisher: false, step: 0, from: { ...at, y: 21 }, dir: { x: 0, y: 0, z: -1 }, ...more }) as unknown as Blow;
let foes: Mob[] = [], hurts: number[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout'] });
  tickWorldClock();
  hurts = [];
  foes = [new Vector3(3, 20, 11.6), new Vector3(4.2, 20, 11), new Vector3(1.8, 20, 10.6)].map((p, i) => ({ ...mobEntity('zombie', i + 1, p), health: 1e5, maxHealth: 1e5 }) as Mob);
  for (const e of foes) ecs.add(e);
  useGameStore.setState({ playerRigidBodyRef: { current: { translation: () => ({ ...at }) } } as never, wonders: NO_WONDERS, isDay: true });
  eye.at.set(at.x, 21.5, at.z); eye.dir.set(0, 0, -1);
  GameMethods.damageMob = vi.fn((id: number) => { hurts.push(id); return foes.find((e) => e.id === id) ?? null; }) as never;
});
afterEach(() => { for (const w of WONDERS) WONDER_DEEDS[w].clear?.(); dropCarry(); vi.useRealTimers(); clearStage(); clearLeft(); delete GameMethods.damageMob; for (const e of [...mobsQuery.entities]) ecs.remove(e); });

/** The moment each answers, played as the game plays it. */
const strike = (w: Wonder, n: number, more: Partial<Blow>) => { const d = WONDER_DEEDS[w], b = blow(more); d.down?.(b, n, false); for (const e of foes) d.met?.(e, { x: 0, z: -1 } as never, b, n); d.done?.(b, true, n); };
const ASKS: Readonly<Record<Wonder, (n: number) => void>> = {
  ...Object.fromEntries((['moonfall', 'skyhook', 'longarm', 'thunderhead', 'shackle'] as const).map((w) => [w, (n: number) => strike(w, n, { finisher: true })])) as Record<'moonfall' | 'skyhook' | 'longarm' | 'thunderhead' | 'shackle', (n: number) => void>,
  ...Object.fromEntries((['riptide', 'bellringer', 'dragonbreath', 'smallwonder', 'tickingbomb', 'broadside'] as const).map((w) => [w, (n: number) => strike(w, n, { heavy: true })])) as Record<'riptide' | 'bellringer' | 'dragonbreath' | 'smallwonder' | 'tickingbomb' | 'broadside', (n: number) => void>,
  irongarden: (n) => WONDER_DEEDS.irongarden.killed!(foes[0], n), firework: (n) => WONDER_DEEDS.firework.killed!(foes[0], n),
  piggybank: (n) => { for (let i = 0; i < 4; i++) WONDER_DEEDS.piggybank.killed!(foes[0], n); },
  keeper: (n) => { useGameStore.setState({ isDay: false, hearthFlame: 0.5 }); foes[0].position.set(4, 51, 4); WONDER_DEEDS.keeper.killed!(foes[0], n); },
  comet: (n) => { foes[0].position.z = 8; WONDER_DEEDS.comet.rolled!(n); WONDER_DEEDS.comet.down!(blow({}), n, false); },
  heavyboots: (n) => { const jump = (y: number, on: boolean) => { feet.grounded = on; useGameStore.setState({ playerRigidBodyRef: { current: { translation: () => ({ ...at, y }) } } as never }); WONDER_DEEDS.heavyboots.step!(0.05, n); }; jump(at.y, false); jump(at.y + 2, false); jump(at.y, true); },
  runup: (n) => { for (let i = 0; i < 40; i++) { const z = at.z + 16 - i * 0.4; useGameStore.setState({ playerRigidBodyRef: { current: { translation: () => ({ ...at, z }) } } as never }); WONDER_DEEDS.runup.step!(0.05, n); } strike('runup', n, {}); },
  porcupine: (n) => WONDER_DEEDS.porcupine.parried!(foes[0], n), bubble: (n) => WONDER_DEEDS.bubble.parried!(foes[0], n),
  cornered: (n) => { useGameStore.setState({ isAlive: true, playerHealth: 5, maxHealth: 100 }); strike('cornered', n, {}); },
};

it.each(WONDERS.flatMap((w) => [[w, 1], [w, WONDER_MOST]] as const))('%s, at %i: something is seen of it, and it leaves nothing standing once it is put away', (w, n) => {
  const seen = () => pictures.length + flights.length + left.length + hurts.length, before = seen();
  ASKS[w](n);
  let most = seen();
  for (let i = 0; i < 8; i++) { pass(0.25, w, n); most = Math.max(most, seen()); }
  expect(most).toBeGreaterThan(before);
  WONDER_DEEDS[w].clear?.();
  pass(0.1);
  if (w !== 'riptide') expect(left).toEqual([]); // a wave runs out on its own
  expect(foes.map((e) => e.smallUntil), 'and nobody stays small').toEqual([undefined, undefined, undefined]);
});

it('a chest gives what its place gives: iron by the sea what the sea gave back, gold there what pirates buried, high up what fell from the sky, oak and any other nothing', () => {
  const beach = (x: number) => x > 10, dry = () => false;
  expect([chestSource('iron', { x: 0, y: 30, z: 0 }, beach), chestSource('gold', { x: 0, y: 30, z: 0 }, beach), chestSource('oak', { x: 0, y: 30, z: 0 }, beach)]).toEqual(['sea', 'pirates', null]);
  expect([chestSource('gold', { x: 0, y: 45, z: 0 }, dry), chestSource('iron', { x: 0, y: 70, z: 0 }, dry)]).toEqual([null, 'sky']);
});

it('a deed gives a wonder to the weapon that did it, tells of it once, and one whose place has no more gives nothing', () => {
  useGameStore.setState({ equipment: { ...useGameStore.getState().equipment, weapon: 'Everfrost' as never }, gameStarted: true });
  const off = watchFinds(), told: WonderNews[] = [], deaf = on(EVENTS.wonderWon, (w) => { told.push(w); });
  emit(EVENTS.dragonSlain, 0);
  expect(told, 'a dragon that fell to friends far away').toEqual([]);
  emit(EVENTS.tookPart, 'dragon');
  expect(told).toEqual([{ id: 'dragonbreath', tier: 1, isNew: true, inIt: true, weapon: 'Everfrost', from: 'dragon' }]);
  useGameStore.setState({ missionCard: { id: 'mission.bell.card.done', at: worldNow() } });
  expect(told.at(-1)).toMatchObject({ id: 'bellringer', from: 'sea' });
  for (let i = 0; i < 6; i++) finds('dragon', true);
  expect([useGameStore.getState().wonders.known.dragonbreath, told.length]).toEqual([WONDER_MOST, 2 + WONDER_MOST - 1]);
  off(); deaf();
  useGameStore.setState({ missionCard: null, gameStarted: false });
});
