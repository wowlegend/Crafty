import { describe, expect, it } from 'vitest';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { registerCreatureTypes } from '../game/creatures.ts';
import { Tracks, type Loose, type Tread, type Walker } from './tracks.ts';
import { gaitOf } from './whoWalks.ts';

const snow: Loose = () => ({ y: 0, kind: 'snow', shore: false });
const boots: Walker = { x: 0, y: 0, z: 0, foot: 'boot', size: 0.4, wide: 0.14, long: 0 };
const trail = (loose = snow) => { const all: Tread[] = [], t = new Tracks(loose, () => 0, (p) => { all.push(p); }); return { t, all, feet: () => all.filter((p) => p.foot), plain: () => all.filter((p) => !p.foot) }; };
const walk = (t: Tracks, metres: number, fps: number, w: Walker = boots, speed = 4) => { for (let i = 0; i <= (metres / speed) * fps; i++) { t.step(1 / fps); t.walks('hero', { ...w, z: (i / fps) * speed }); } };

describe('a trail in snow and sand', () => {
  it('is one foot after the other, as far apart at any frame rate, with a shallow way between them', () => {
    for (const fps of [30, 120]) {
      const { t, feet, plain } = trail();
      walk(t, 20, fps);
      const at = feet();
      expect(at.length, `${fps}`).toBeGreaterThan(17);
      expect(at.length, `${fps}`).toBeLessThan(27);
      for (let i = 1; i < at.length; i++) expect(Math.sign(at[i]!.x), 'left, then right').toBe(-Math.sign(at[i - 1]!.x));
      expect(plain()).toHaveLength(at.length);
      expect(Math.max(...plain().map((p) => p.deep))).toBeLessThan(0.5);
    }
  });
  it('is not left by one who stands, flies, or was set down somewhere else, nor on rock', () => {
    const { t, all } = trail(), rock = trail(() => null);
    for (let i = 0; i < 100; i++) { t.step(1 / 60); t.walks('a', { ...boots, x: Math.sin(i) * 0.005 }); t.walks('b', { ...boots, y: 3, z: i * 0.1 }); t.walks('c', { ...boots, z: i * 40 }); }
    walk(rock.t, 20, 60);
    expect([all.length, rock.all.length]).toEqual([0, 0]);
  });
  it('has one hollow where somebody comes down from a height, and none for a hop', () => {
    for (const [high, hollows] of [[6, 1], [1, 0]] as const) {
      const { t, all } = trail();
      for (let i = 0; i < 90; i++) { t.step(1 / 60); t.walks('hero', { ...boots, y: Math.max(0, high * (1 - (i / 40) ** 2)) }); }
      expect(all, `from ${high} m`).toHaveLength(hollows);
    }
  });
  it('fits whoever left it', () => {
    registerCreatureTypes();
    expect([gaitOf('zombie')?.foot, gaitOf('cow')?.foot, gaitOf('duskhound')?.foot, gaitOf('spider')?.foot]).toEqual(['boot', 'hoof', 'paw', 'point']);
    for (const [type, m] of Object.entries(MOB_TYPES)) expect(gaitOf(type) === null, type).toBe(!!m.float);
  });
});
