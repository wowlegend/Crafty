// @vitest-environment jsdom
// How a child's blows and her creatures' are weighed (game/heroes.ts CHILD), through the running CombatSystem.
import { cleanup, render } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import { ecs } from '../ecs/world.ts';
import { chooseHero, CHILD, HEROES } from '../game/heroes.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { GameMethods } from '../GameMethods.ts';
import { CombatSystem } from './CombatSystem.tsx';

vi.mock('../audio/SoundManager', () => ({ useGameSounds: () => ({ playHit: () => {} }) }));
const spawn = (health: number) => ecs.add({ id: 'one', type: 'zombie', isMob: true, health, maxHealth: health, xp: 10, passive: false, knockback: null, isAggro: true, lastHit: 0, position: new THREE.Vector3() } as unknown as Mob);

beforeEach(() => { render(<CombatSystem />); chooseHero(HEROES.findIndex((h) => h.child)); });
afterEach(() => { cleanup(); chooseHero(0); for (const e of [...ecs.entities]) ecs.remove(e); });

it('strikes lightly herself, and hard by her creatures', () => {
  const e = spawn(1000);
  GameMethods.damageMob!('one', 100, 'physical', 'player-dot', true);
  expect(1000 - e.health).toBe(Math.round(100 * CHILD.deals));
  const was = e.health;
  GameMethods.damageMob!('one', 100, 'physical', 'ally', true);
  expect(was - e.health).toBe(Math.round(100 * CHILD.leads));
});
it("leaves a friend's creature its own blow, which their page has weighed", () => {
  const e = spawn(1000);
  GameMethods.damageMob!('one', 100, 'physical', 'ally', true, {});
  expect(1000 - e.health).toBe(100);
});
it('leaves the end of whoever leads a night to the hand of a hero who is near', () => {
  chooseHero(0);
  const e = spawn(1000);
  e.elite = 'bloodlord';
  for (let i = 0; i < 30; i++) GameMethods.damageMob!('one', 100, 'physical', 'ally');
  expect(e.health).toBe(120);
  e.position.x = 500;
  GameMethods.damageMob!('one', 130, 'physical', 'ally');
  expect(e.health, 'one that nobody is near is theirs').toBeLessThanOrEqual(0);
});
it('ends what is meant to end', () => {
  const e = spawn(100_000);
  GameMethods.damageMob!('one', 100_001, 'physical', 'player');
  expect(e.health).toBeLessThanOrEqual(0);
});
it("is paid for what her creatures fell, and not for a friend's", () => {
  const sources: string[] = [], off = on(EVENTS.mobKill, (...a: unknown[]) => { sources.push(JSON.stringify(a)); });
  spawn(5); GameMethods.damageMob!('one', 50, 'physical', 'ally');
  for (const e of [...ecs.entities]) ecs.remove(e);
  spawn(5); GameMethods.damageMob!('one', 50, 'physical', 'ally', false, {});
  off();
  expect(sources).toHaveLength(2);
  expect(sources[0]).toContain('"player"');
  expect(sources[1]).not.toContain('"player"');
});
