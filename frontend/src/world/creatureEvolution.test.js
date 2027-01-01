import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { Vector3 } from 'three';
import { useWords } from '../store/words.ts';
import { ecs, alliesQuery } from '../ecs/world';
import { emitMobKill } from '../game/mobKillBus.js';
import { mobEntity } from '../game/mobTypes.js';
import { CREATURES, registerCreatureTypes } from '../game/creatures.js';
import { EVENTS, on } from '../game/eventBus.ts';
import { SETTLES_MS, TURNS_MS, lightOf, swellOf } from '../game/growing.ts';
import { installCreatureEvolution } from './creatureEvolution.js';

registerCreatureTypes();

const ally = (type, id, extra = {}) => {
  const e = mobEntity(type, id, new Vector3(3, 10, -2), 1.2);
  delete e.isMob;
  return ecs.add({ ...e, isAlly: true, baseType: type, ...extra });
};

let off = null, calm = true, told = [], turns = [], unhear = null;
beforeEach(() => { vi.useFakeTimers(); calm = true; told = []; turns = []; const deaf = [on(EVENTS.friendNews, (n) => told.push(n)), on(EVENTS.friendTurns, (_at, _yaw, into) => turns.push(into))]; unhear = deaf[1]; return () => { for (const d of deaf) d(); }; });
afterEach(() => {
  vi.useRealTimers();
  off?.();
  off = null;
  for (const a of [...alliesQuery.entities]) ecs.remove(a);
});

function install() {
  const state = { squad: [], gameStarted: true, isAlive: true, triggerGPUSparks: vi.fn(), noteCreatures: vi.fn() };
  const store = { getState: () => state, setState: (p) => Object.assign(state, p) };
  off = installCreatureEvolution(store, () => calm);
  return state;
}

const wins = (n, source = 'player') => { for (let i = 0; i < n; i++) emitMobKill('zombie', [0, 0, 0], source); };

describe('a squad creature evolving', () => {
  it('evolves a first stage on its tenth victory, where it stood, whole, as the next of its line', () => {
    const s = install();
    ally('scorchnewt', 'ally_1');
    wins(9);
    expect(alliesQuery.entities.map((a) => a.type)).toEqual(['scorchnewt']);
    expect(s.squad).toEqual([{ type: 'scorchnewt', wins: 9 }]);
    calm = false;
    wins(1, 'ally');
    vi.advanceTimersByTime(5000);
    expect(alliesQuery.entities.map((a) => a.type), 'nobody would see it in a fight').toEqual(['scorchnewt']);
    calm = true;
    vi.advanceTimersByTime(1000);
    const [old] = alliesQuery.entities;
    expect([old.type, !!old.change, turns], 'it is seen to change, for a while').toEqual(['scorchnewt', true, ['slagrunner']]);
    vi.advanceTimersByTime(TURNS_MS - 700);
    const [e] = alliesQuery.entities;
    expect(e.type).toBe('slagrunner');
    expect(e.change.born).toBe(true);
    expect(e.missionSize).toBeLessThan(1);
    vi.advanceTimersByTime(SETTLES_MS + 200);
    expect([e.missionSize, e.change], 'and grows into its size').toEqual([undefined, undefined]);
    expect([e.id, e.position.x, e.position.z, e.rotation]).toEqual(['ally_1', 3, -2, 1.2]);
    expect(e.health).toBe(CREATURES.slagrunner.health);
    expect([e.isAlly, e.isMob, e.baseType]).toEqual([true, undefined, 'slagrunner']);
    expect(s.squad).toEqual([{ type: 'slagrunner' }]);
    expect(told).toEqual([{ kind: 'grown', type: 'slagrunner', from: 'scorchnewt', first: true, starlit: false }]);
    expect(s.noteCreatures.mock.calls).toEqual([[[], ['scorchnewt'], []], [[], ['slagrunner'], []]]);
  });

  it('gives the stars in their steps to whoever has a first starlit one, and says so once', () => {
    const kept = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) });
    const s = install();
    s.addNotification = vi.fn();
    ally('coilet', 'ally_1');
    ally('coilet', 'ally_2', { starlit: true });
    ally('runekit', 'ally_3', { starlit: true });
    vi.advanceTimersByTime(20_000);
    expect(s.addNotification.mock.calls).toEqual([['step.won.stars', 'quest']]);
    vi.unstubAllGlobals();
  });

  it('leaves a starlit one starlit, for its picture, its save and the guide', () => {
    const s = install();
    ally('scorchnewt', 'ally_1', { creatureWins: 9, starlit: true });
    wins(1);
    vi.advanceTimersByTime(3000);
    expect(alliesQuery.entities[0].type).toBe('slagrunner');
    expect(alliesQuery.entities[0].starlit).toBe(true);
    expect(s.squad).toEqual([{ type: 'slagrunner', starlit: true }]);
    expect(s.noteCreatures).toHaveBeenLastCalledWith([], ['slagrunner'], ['slagrunner']);
  });

  it('waits for a page to be closed', () => {
    const s = install();
    Object.assign(s, { showInventory: true });
    ally('scorchnewt', 'ally_1', { creatureWins: 10 });
    vi.advanceTimersByTime(5000);
    expect(alliesQuery.entities[0].change).toBe(undefined);
    s.showInventory = false;
    vi.advanceTimersByTime(300);
    expect(alliesQuery.entities[0].change).toBeTruthy();
  });

  it('waits while a lord that fell has the middle of the screen: it would go unfilmed', () => {
    install();
    useWords.setState({ taken: true });
    ally('scorchnewt', 'ally_1', { creatureWins: 10 });
    vi.advanceTimersByTime(5000);
    expect(alliesQuery.entities[0].change).toBe(undefined);
    useWords.setState({ taken: false });
    vi.advanceTimersByTime(300);
    expect(alliesQuery.entities[0].change).toBeTruthy();
  });

  it('waits for the camera, which comes some seconds after the world', () => {
    install();
    unhear();
    ally('scorchnewt', 'ally_1', { creatureWins: 10 });
    vi.advanceTimersByTime(9000);
    expect([alliesQuery.entities[0].type, alliesQuery.entities[0].change]).toEqual(['scorchnewt', undefined]);
  });

  it('lets one that is gone in the middle of its change be gone', () => {
    install();
    const a = ally('scorchnewt', 'ally_1', { creatureWins: 9 });
    wins(1);
    vi.advanceTimersByTime(500);
    ecs.remove(a);
    vi.advanceTimersByTime(9000);
    expect([alliesQuery.entities.length, told.length]).toEqual([0, 0]);
  });

  it('counts no victory a hazard makes, and nothing for a mob that is no creature', () => {
    const s = install();
    ally('scorchnewt', 'ally_1');
    ally('zombie', 'ally_2');
    wins(12, 'hazard');
    expect(alliesQuery.entities.map((a) => a.type)).toEqual(['scorchnewt', 'zombie']);
    wins(2);
    expect(s.squad).toEqual([{ type: 'scorchnewt', wins: 2 }, { type: 'zombie' }]);
  });

  it('takes a second stage on to its final stage at 60 more, and a final stage nowhere', () => {
    install();
    ally('slagrunner', 'ally_1', { creatureWins: 59 });
    ally('calderox', 'ally_2');
    wins(1);
    vi.advanceTimersByTime(5000);
    expect(alliesQuery.entities.map((a) => a.type).sort()).toEqual(['calderox', 'calderox']);
    expect(told).toHaveLength(1);
  });
});

it('the light of a change comes and goes once, and its heartbeat is never quick enough to do harm', () => {
  const c = { at: 0, colour: '#fff' }, up = Array.from({ length: 24 }, (_, i) => lightOf(c, i * 100)), down = Array.from({ length: 16 }, (_, i) => lightOf({ ...c, born: true }, i * 100));
  expect([up[0], up.at(-1), down[0], down.at(-1)]).toEqual([0, 1, 1, 0]);
  expect([...up].sort((a, b) => a - b)).toEqual(up);
  let beats = 0;
  for (let t = 10; t < TURNS_MS; t += 10) if (swellOf(c, t) > 1 && swellOf(c, t - 10) <= 1) beats += 1;
  expect(beats / (TURNS_MS / 1000)).toBeLessThan(3);
});
