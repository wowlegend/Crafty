// A child (heroes.ts CHILD): what it changes in the running store and in the monsters' mind.
import { afterEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../store/useGameStore.tsx';
import { chooseHero, HEROES } from './heroes.ts';
import { think } from './mobBrain.ts';
import { hunted, inHerLight, type Prey } from './mobPrey.ts';
import { buildMobPayload } from './mobStateSync.ts';
import type { Mob } from '../ecs/entity.ts';

const TANSY = HEROES.findIndex((h) => h.id === 'tansy');
afterEach(() => chooseHero(0));

const husk = (over: Partial<Mob> = {}) => ({ id: 1, type: 'husk', position: { x: 4, y: 0, z: 0 }, rotation: 0, health: 90, maxHealth: 90, isAggro: true, ...over }) as unknown as Mob;
const mind = (e: Mob, players: Prey[]) => think({ type: 'TICK', playerPos: [0, 1, 0], players, now: 1000, delta: 1 / 15, mobs: [buildMobPayload(e)] }).updates[0];

describe('a child', () => {
  it('is hurt by nothing', () => {
    const { damagePlayer } = useGameStore.getState();
    useGameStore.setState({ isAlive: true, atTitle: false, playerHealth: 100, maxHealth: 100, damageLockouts: {}, _spawnTime: 0 });
    chooseHero(TANSY);
    damagePlayer(40, 'melee', null, 'mob:1');
    expect(useGameStore.getState().playerHealth).toBe(100);
    chooseHero(0);
    damagePlayer(40, 'melee', null, 'mob:2');
    expect(useGameStore.getState().playerHealth).toBeLessThan(100);
  });
  it('is looked past by what hunts, and not by one that keeps a place', () => {
    const her: Prey = { id: 0, x: 0, y: 1, z: 0, spared: true }, him: Prey = { ...her, spared: false };
    expect(mind(husk(), [him]).isAggro).toBe(true);
    expect(mind(husk(), [her]).isAggro).toBe(false);
    expect(mind(husk({ elite: 'captain' }), [her]).isAggro).toBe(true);
  });
  it('leaves her friends hunted', () => {
    const her: Prey = { id: 0, x: 0, y: 1, z: 0, spared: true }, him: Prey = { id: 2, x: 9, y: 1, z: 0 };
    expect(hunted([her, him])).toEqual([him]);
    expect(hunted([her])).toEqual([her]);
  });
  it('carries a light the dark is slow in', () => {
    expect(inHerLight({ x: 3, y: 0, z: 0 }, [{ x: 0, y: 1, z: 0 }])).toBeLessThan(1);
    expect(inHerLight({ x: 9, y: 0, z: 0 }, [{ x: 0, y: 1, z: 0 }])).toBe(1);
    expect(inHerLight({ x: 3, y: 0, z: 0 }, [])).toBe(1);
  });
});
