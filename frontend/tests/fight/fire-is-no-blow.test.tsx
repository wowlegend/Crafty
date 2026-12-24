// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import { ecs } from '../../src/ecs/world.ts';
import type { Mob } from '../../src/ecs/world.ts';
import { CombatSystem } from '../../src/systems/CombatSystem.tsx';
import { GameMethods } from '../../src/GameMethods.ts';

vi.mock('../../src/SoundManager', () => ({ useGameSounds: () => ({ playHit: () => {} }) }));

// Every tick of fire used to land as a blow does: the monster flashed white, was pushed off and cried out, and a real cut among the ticks was lost in them.
describe('fire that burns on', () => {
  afterEach(() => { cleanup(); for (const e of [...ecs.entities]) ecs.remove(e); });

  it('hurts and kills, but neither flashes nor pushes', () => {
    render(<CombatSystem />);
    const e = ecs.add({ id: 9100, isMob: true, type: 'zombie', health: 40, maxHealth: 40, xp: 1, damage: 1, speed: 1, knockback: null, isAggro: false, lastHit: 0, position: new THREE.Vector3(3, 0, 3) } as unknown as Mob);
    GameMethods.damageMob?.(9100, 5, 'fireball', 'player-dot', true);
    expect([e.health, e.lastHit, e.knockback]).toEqual([35, 0, null]);
    GameMethods.damageMob?.(9100, 5, 'fireball', 'player-dot');
    expect(e.health).toBe(30);
    expect(e.lastHit).toBeGreaterThan(0);
    GameMethods.damageMob?.(9100, 50, 'fireball', 'player-dot', true);
    expect(e.dyingUntil).toBeGreaterThan(0);
  });
});
