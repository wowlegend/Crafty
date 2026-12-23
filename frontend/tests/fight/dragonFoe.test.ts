// The dragon as one who is fought blade to body (src/fight/dragonFoe.ts): which limb a hero has before them, and what a turned bite does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bossCombat, resetBossCombat } from '../../src/game/bossCombat.ts';
import { worldNow } from '../../src/game/worldClock.ts';
import { dragonFoe } from '../../src/fight/dragonFoe.ts';
import { sweep } from '../../src/fight/contact.ts';

const bone = (x: number, y: number, z: number) => ({ matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] } });
/** It stands at the origin and looks along +z: the belly two metres up, a foreleg down to the ground at each side. */
const BONES: Record<string, ReturnType<typeof bone>> = {
  neck: bone(0, 2.8, 1.4), neck2: bone(0, 3.8, 2), head: bone(0, 4.2, 2.4), hips: bone(0, 2.3, -1.2), spine: bone(0, 2.4, -0.4), chest: bone(0, 2.4, 0.7),
  arm_L: bone(0.8, 2.2, 0.8), fore_L: bone(1, 1.3, 0.6), hand_L: bone(1, 0.2, 1), arm_R: bone(-0.8, 2.2, 0.8), fore_R: bone(-1, 1.3, 0.6), hand_R: bone(-1, 0.2, 1),
};
const root = { getObjectByName: (n: string) => BONES[n] } as never;

describe('the dragon, limb by limb', () => {
  beforeEach(() => { resetBossCombat(bossCombat); Object.assign(bossCombat, { active: true, health: 400, maxHealth: 420, yaw: 0 }); dragonFoe.wear(root); });
  afterEach(() => { dragonFoe.wear(null); resetBossCombat(bossCombat); vi.restoreAllMocks(); });

  it('gives the hero the leg before them, and an edge at the height of an arm meets it', () => {
    const me = { x: 1, y: 0, z: 2.4 };
    expect(dragonFoe.stands(me, Math.PI, false)).toBe(true);
    const { f } = dragonFoe;
    expect(Math.hypot(f.x - me.x, f.z - me.z)).toBeLessThan(1.8);
    expect(f.x).toBeCloseTo(1, 0);
    expect(f.aim).toBeLessThan(1.7);
    const cut = sweep([[0, 0.8, 1.2, 0.4, 0, 0, 1], [100, -0.8, 1.2, 0.4, 0, 0, 1]], [0.2, 1.1], 0, 100, { ...me, yaw: Math.PI }, { ...me, yaw: Math.PI }, f.shape, f);
    expect(cut?.part).toBe('legs');
  });

  it('is out of reach in the air, and gone when it is dead', () => {
    bossCombat.airborne = true;
    expect(dragonFoe.stands({ x: 1, y: 0, z: 2.4 }, Math.PI, false)).toBe(false);
    bossCombat.airborne = false; bossCombat.health = 0;
    expect(dragonFoe.stands({ x: 1, y: 0, z: 2.4 }, Math.PI, false)).toBe(false);
  });

  it('keeps the eye behind the hero out of its body', () => {
    dragonFoe.stands({ x: 0, y: 0, z: 3 }, Math.PI, false);
    expect(dragonFoe.clear({ x: 0, y: 1.8, z: 3 }, { x: 0, y: 0.1, z: -1 }, 4)).toBeLessThan(2);
    expect(dragonFoe.clear({ x: 0, y: 1.8, z: 3 }, { x: 0, y: 0.1, z: 1 }, 4)).toBe(4);
  });

  it('is thrown open by a bite turned away, but not while it steadies after a fall', () => {
    bossCombat.windupUntil = 1e12;
    dragonFoe.parried();
    expect(bossCombat.windupUntil).toBe(0);
    expect(bossCombat.staggerUntil).toBeGreaterThan(worldNow() + 1000);
    bossCombat.staggerUntil = 0; bossCombat.immuneUntil = worldNow() + 5000;
    dragonFoe.parried();
    expect(bossCombat.staggerUntil).toBe(0);
  });
});
