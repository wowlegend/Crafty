import { describe, it, expect } from 'vitest';
import { BEASTS, beastPose, faceWay, makeBeastPose, type BeastDeed } from './beastForms.ts';

const NOW = 100_000, W = 50_000;
const deed = (over: Partial<BeastDeed> = {}): BeastDeed => ({ speed: 0, ahead: 1, vy: 0, grounded: true, bornAt: 0, strikeAt: 0, hurtAt: 0, powerAt: 0, ...over });

describe('what a beast plays for what its player does', () => {
  it('every clip it can ask for is one its model carries, whatever the player does', () => {
    for (const el of Object.keys(BEASTS) as (keyof typeof BEASTS)[]) {
      const asked = new Set<string>();
      for (const speed of [0, 1, 2, 4, 8, 14, 27]) for (const ahead of [1, 0, -1]) for (const vy of [-20, -3, 0, 6]) for (const grounded of [true, false]) {
        for (const ago of [Infinity, 50, 300, 600, 900]) for (const what of ['bornAt', 'strikeAt', 'hurtAt', 'powerAt'] as const) {
          const at = ago === Infinity ? 0 : (what === 'powerAt' ? W : NOW) - ago;
          const p = beastPose(el, deed({ speed, ahead, vy, grounded, [what]: at }), NOW, W, makeBeastPose());
          expect(BEASTS[el].loops, `${el}`).toContain(p.loop);
          if (p.held) expect(BEASTS[el].held, `${el}`).toContain(p.held);
          expect(Number.isFinite(p.rate) && p.rate !== 0 && p.t >= 0).toBe(true);
          asked.add(p.loop); if (p.held) asked.add(p.held);
        }
      }
      expect([...asked].sort(), `${el}: a clip nothing plays`).toEqual([...BEASTS[el].loops, ...BEASTS[el].held].sort());
    }
  });

  it('a strike shows on the frame it lands and lets go, and a run backwards runs backwards', () => {
    for (const el of Object.keys(BEASTS) as (keyof typeof BEASTS)[]) {
      expect(beastPose(el, deed({ strikeAt: NOW - 10 }), NOW, W, makeBeastPose()).held).not.toBeNull();
      expect(beastPose(el, deed({ strikeAt: NOW - 900 }), NOW, W, makeBeastPose()).held).toBeNull();
    }
    expect(beastPose('ice', deed({ speed: 6, ahead: -1 }), NOW, W, makeBeastPose()).rate).toBeLessThan(0);
  });

  it('it turns toward where it goes, and to the look when it strikes', () => {
    const left = deed({ speed: 8, ahead: 0 });
    let yaw = 0;
    for (let i = 0; i < 60; i++) yaw = faceWay(yaw, left, 1, false, 1 / 60);
    expect(yaw).toBeGreaterThan(0.9);
    for (let i = 0; i < 60; i++) yaw = faceWay(yaw, left, 1, true, 1 / 60);
    expect(Math.abs(yaw)).toBeLessThan(0.05);
  });
});
