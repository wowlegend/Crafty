import { describe, expect, it } from 'vitest';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { registerCreatureTypes } from '../game/creatures.ts';
import { MOST, Tracks, type Loose, type Walker } from './tracks.ts';
import { gaitOf } from './whoWalks.ts';

const flat: Loose = () => ({ y: 0, kind: 'snow', shore: false });
const boots: Walker = { x: 0, y: 0, z: 0, foot: 'boot', size: 0.4, wide: 0.14, long: 0 };
const stamps = (t: Tracks) => { const a = t.mesh.geometry.getAttribute('stamp'); return Array.from({ length: t.made }, (_, i) => [a.getX(i), a.getZ(i)] as const); };
const walk = (t: Tracks, metres: number, fps: number, w: Walker = boots, speed = 4) => { for (let i = 0; i <= (metres / speed) * fps; i++) { t.step(1 / fps); t.walks('hero', { ...w, z: (i / fps) * speed }); } };

describe('a trail in snow and sand', () => {
  it('is one foot after the other, as far apart at any frame rate', () => {
    for (const fps of [30, 120]) {
      const t = new Tracks(flat, () => 0);
      walk(t, 20, fps);
      const at = stamps(t);
      expect(at.length, `${fps}`).toBeGreaterThan(17);
      expect(at.length, `${fps}`).toBeLessThan(27);
      for (let i = 1; i < at.length; i++) expect(Math.sign(at[i][0]), 'left, then right').toBe(-Math.sign(at[i - 1][0]));
    }
  });
  it('is not left by one who stands, flies, or was set down somewhere else', () => {
    const t = new Tracks(flat, () => 0);
    for (let i = 0; i < 100; i++) { t.step(1 / 60); t.walks('a', { ...boots, x: Math.sin(i) * 0.005 }); t.walks('b', { ...boots, y: 3, z: i * 0.1 }); t.walks('c', { ...boots, z: i * 40 }); }
    expect(t.made).toBe(0);
  });
  it('fills up again, and has a bound', () => {
    const t = new Tracks(flat, () => 0);
    walk(t, 1500, 30, boots, 9);
    expect(t.made).toBe(MOST);
    expect(t.mesh.visible).toBe(true);
    for (let i = 0; i < 110; i++) t.step(1);
    expect([t.mesh.visible, t.made]).toEqual([false, 0]);
  });
  it('fits whoever left it', () => {
    registerCreatureTypes();
    expect([gaitOf('zombie')?.foot, gaitOf('cow')?.foot, gaitOf('duskhound')?.foot, gaitOf('spider')?.foot]).toEqual(['boot', 'hoof', 'paw', 'point']);
    for (const [type, m] of Object.entries(MOB_TYPES)) expect(gaitOf(type) === null, type).toBe(!!m.float);
  });
});
