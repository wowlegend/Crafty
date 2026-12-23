// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

// A spell, an XP orb, a dropped gem and the night's fireflies move as far in a second at 120 frames a second as at 60. Each
// is the game's own component, stepped through R3F's loop.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
vi.mock('@react-three/drei', () => ({ Outlines: () => null }));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { EnhancedSpellProjectile } = await import('./spellVfx.jsx');
const { XPOrbRender, LootDropRender } = await import('./pickupVfx.jsx');
const { WeatherSystem } = await import('./WeatherSystem.jsx');
const { useGameStore } = await import('../store/useGameStore.jsx');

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

  it('the fireflies drift as far in a second at 120 fps as at 60', async () => {
    useGameStore.setState({ isDay: false, qualityTier: 'high', playerPosition: { x: 0, y: 0, z: 0 } });
    const flown = async (fps) => {
      let n = 0;
      vi.spyOn(Math, 'random').mockImplementation(() => (n = (n * 16807 + 11) % 2147483647) / 2147483647); // the same cloud both times
      h = await mountR3F(<WeatherSystem />);
      const cloud = h.three().scene.children[0].children[2];
      const place = (i) => { const m = new THREE.Matrix4(); cloud.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); };
      await h.step(1, 1e-6);
      const from = Array.from({ length: cloud.count }, (_, i) => place(i));
      await h.step(fps, 1 / fps);
      const far = from.map((p, i) => place(i).distanceTo(p));
      await h.unmount();
      h = null;
      return far;
    };
    const slow = await flown(60), fast = await flown(120);
    expect(slow.length, 'SETUP: no cloud').toBe(30);
    expect(slow.filter((d) => d > 0.5).length, 'the fireflies hang still').toBeGreaterThan(20);
    slow.forEach((d, i) => expect(Math.abs(fast[i] - d), `firefly ${i}: ${d.toFixed(2)} m at 60 fps, ${fast[i].toFixed(2)} m at 120`).toBeLessThan(0.05));
  });
});
