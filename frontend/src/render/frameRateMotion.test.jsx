// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

// A spell, an XP orb and a dropped gem move as far in a second at 120 frames a second as at 60. Each
// is the game's own component, stepped through R3F's loop.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei', () => ({ Outlines: () => null }));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { EnhancedSpellProjectile } = await import('./spellVfx.jsx');
const { XPOrbRender, LootDropRender } = await import('./pickupVfx.jsx');

let h = null;
afterEach(async () => { await h?.unmount(); h = null; vi.restoreAllMocks(); });

const at = () => new THREE.Vector3(0, 60, 0);
const spell = (type) => <EnhancedSpellProjectile projectile={{ id: 1, type, size: 1, position: at(), velocity: new THREE.Vector3(0, 0, -20) }} />;
const turned = (scene) => {
  let most = 0;
  scene.traverse((o) => { most = Math.max(most, Math.abs(o.rotation.y)); });
  return most;
};
const TURNING = {
  'a fireball': () => spell('fireball'),
  'an arcane orb': () => spell('arcane'),
  'an XP orb': () => <XPOrbRender entity={{ position: at() }} />,
  'a dropped gem': () => <LootDropRender entity={{ position: at(), item: 'Iron Sword' }} />,
};

describe('motion by time, not by frames', () => {
  it.each(Object.keys(TURNING))('%s turns as far in half a second at 120 fps as at 60', async (what) => {
    const after = async (fps) => {
      h = await mountR3F(TURNING[what]());
      await h.step(fps / 2, 1 / fps);
      const angle = turned(h.three().scene);
      await h.unmount();
      h = null;
      return angle;
    };
    const slow = await after(60), fast = await after(120);
    expect(slow, 'it does not turn at all').toBeGreaterThan(0.3);
    expect(fast).toBeCloseTo(slow, 6);
  });
});
