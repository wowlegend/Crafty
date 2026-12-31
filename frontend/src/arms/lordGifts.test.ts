// What the lords' gifts do while they are worn, and what most of them ask for it, through the real store, events and flights.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { EVENTS, emit } from '../game/eventBus.ts';
import { glassDealt, LORD_GIFTS, gullet, type GiftName } from '../game/relics.ts';
import { flights } from '../powers/stage.ts';
import { eye } from '../powers/eye.ts';
import { lampsAt, startLordGifts, stepLordGifts } from './lordGifts.ts';

const s = () => useGameStore.getState();
let stop: () => void, id = 4000;
const wear = (relic: GiftName) => useGameStore.setState({ equipment: { ...s().equipment, relic }, relicTiers: { [relic]: 1 } });
const bears = (wound: number, source = 'melee', from: { x: number; z: number } | null = null) => GameMethods.gifts!.bears(wound, source as never, from as never);
const foe = (x: number, z: number) => ecs.add({ id: ++id, isMob: true, type: 'zombie', health: 100, maxHealth: 100, rotation: 0, position: new THREE.Vector3(x, 52.5, z) } as never) as Mob;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] });
  vi.advanceTimersByTime(5000);
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ isAlive: true, isDay: false, nightCount: 3, playerHealth: 50, maxHealth: 100, playerPosition: { x: 40, y: 52.5, z: 0 } } as never);
  eye.dir.x = 0; eye.dir.y = 0; eye.dir.z = 1;
  flights.length = 0; lampsAt.fill(0);
  stop = startLordGifts();
});
afterEach(() => { stop(); for (const e of [...mobsQuery.entities]) ecs.remove(e); vi.useRealTimers(); });

describe('a gift worn', () => {
  it('every one has a power', () => { for (const g of Object.values(LORD_GIFTS)) expect(g.power).toBeTruthy(); });

  it('the Unburnt Coal is healed by fire, and hurt more by all else', () => {
    wear('Unburnt Coal');
    expect(bears(10, 'fire')).toBe(0);
    expect(s().playerHealth).toBe(60);
    expect(bears(10)).toBe(12);
    useGameStore.setState({ playerPosition: { x: 0.5, y: 52.5, z: -1 }, hearthLit: true, hearthFlame: 1 } as never);
    for (let i = 0; i < 40; i++) stepLordGifts(s(), 0.1);
    expect(s().playerHealth).toBeGreaterThan(60);
  });

  it('the Stone Face takes less from before, and more from behind', () => {
    wear('Stone Face');
    expect(bears(20, 'melee', { x: 40, z: 5 })).toBeLessThan(20);
    expect(bears(20, 'melee', { x: 40, z: -5 })).toBe(30);
  });

  it('the Borrowed Lamps take three wounds, and the fourth is worse', () => {
    wear('Borrowed Lamps');
    expect([bears(10), bears(10), bears(10), bears(10)]).toEqual([0, 0, 0, 15]);
  });

  it('two worn together both do what they say, and a wound that gets through empties the gullet', () => {
    useGameStore.setState({ equipment: { ...s().equipment, relic: 'Unburnt Coal', relic2: 'Dry Gullet' }, relicTiers: {} });
    gullet.kills = 3;
    expect([bears(10), gullet.kills]).toEqual([12, 0]);
    useGameStore.setState({ equipment: { ...s().equipment, relic: 'Stone Face', relic2: 'Unburnt Coal' } });
    expect([bears(100, 'melee', { x: 40, z: 5 }), bears(100, 'melee', { x: 40, z: -5 }), bears(100, 'fire')]).toEqual([84, 180, 0]);
  });

  it('the Second Skin catches one death from dawn to dawn', () => {
    useGameStore.setState({ isDay: true, skinHeld: null });
    wear('Second Skin');
    expect(GameMethods.gifts!.catches()).toBe(true);
    expect(s().playerHealth).toBeGreaterThan(1);
    useGameStore.setState({ isDay: false, nightCount: 4 });
    expect(GameMethods.gifts!.catches()).toBe(false);
    useGameStore.setState({ isDay: true });
    expect(GameMethods.gifts!.catches()).toBe(true);
  });

  it('the Mirror Shard answers a parry, and Light Fingers a heavy blow, with the last spell cast', () => {
    foe(40, 6);
    wear('Mirror Shard');
    GameMethods.gifts!.parried({ x: 40, z: 6 } as never);
    expect(flights).toHaveLength(1);
    wear('Light Fingers');
    emit(EVENTS.verbUsed, 'heavy');
    expect(flights).toHaveLength(2);
    expect(flights[1].vz).toBeGreaterThan(20);
  });

  it('the Dry Gullet grows with each kill till a wound empties it; the Night Lamp is strong by night and weak by day', () => {
    const e = foe(40, 3);
    wear('Dry Gullet');
    const before = glassDealt(s());
    emit(EVENTS.mobKill, 'zombie', [40, 52, 3], 'player', e);
    expect(glassDealt(s())).toBeGreaterThan(before);
    bears(5);
    expect(glassDealt(s())).toBe(before);
    wear('Night Lamp');
    const night = glassDealt(s());
    useGameStore.setState({ isDay: true });
    expect(glassDealt(s())).toBeLessThan(night);
  });
});
