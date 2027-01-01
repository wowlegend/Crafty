import { PerspectiveCamera } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { playWings } from '../audio/wings.ts';
import { skyBird } from '../render/birdLook.ts';
import { nearBird } from '../render/birdShape.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { makeBirds } from './BirdsView.tsx';
import { CELL, DOVES, dusk, flockIn, KINDS, IN_FLOCK, scares } from './birds.ts';

vi.mock('../audio/wings.ts', () => ({ playWings: vi.fn() }));
const land = (biome: 'plains' | 'jungle', isWater = false, sand = false) => () => ({ biome, isWater, sand });

describe('the birds of the land', () => {
  it('feed in the same squares each time, in about half of them, never on water nor in the village', () => {
    let some = 0;
    for (let cx = -12; cx < 12; cx++) for (let cz = -12; cz < 12; cz++) {
      const flock = flockIn(cx, cz, 7, land('plains'));
      expect(flock).toEqual(flockIn(cx, cz, 7, land('plains')));
      expect(flockIn(cx, cz, 7, land('plains', true))).toBeNull();
      if (!flock) continue;
      some++;
      expect(Math.hypot(flock.x, flock.z)).toBeGreaterThan(30);
      expect(Math.floor(flock.x / CELL)).toBe(cx); expect(Math.floor(flock.z / CELL)).toBe(cz);
      expect(flock.kind).toBe('lark');
      expect(flockIn(cx, cz, 7, land('jungle'))!.kind).toBe('parrot');
      expect(flockIn(cx, cz, 7, land('jungle', false, true))!.kind).toBe('gull'); // on a beach
    }
    expect(some / 24 ** 2).toBeGreaterThan(0.5); expect(some / 24 ** 2).toBeLessThan(0.7);
    for (const { count } of Object.values(KINDS)) expect(count).toBeLessThanOrEqual(IN_FLOCK);
  });
  it('go up for one who runs from further than for one who walks, and let one who stands still come close', () => {
    const { round } = KINDS.lark;
    expect(scares(round + 7, 6, 'lark')).toBe(true); expect(scares(round + 7, 1.5, 'lark')).toBe(false);
    expect(scares(round + 2, 1.5, 'lark')).toBe(true); expect(scares(round + 2, 0, 'lark')).toBe(false);
  });
  it('do not hear who runs through a cave under them, or rides the sky over them', () => {
    const run = (y: number) => {
      const birds = makeBirds(), camera = new PerspectiveCamera(), to = (x: number) => { useGameStore.setState({ playerPosition: { x, y, z: DOVES.z }, getMobGroundLevel: () => 40, gameTime: 0 } as never); birds.step(0.1, camera); };
      vi.mocked(playWings).mockClear();
      for (let i = 0; i < 6; i++) to(DOVES.x + 30); // time to see them, and for them to sit down
      for (let x = 29.5; x > -10; x -= 0.5) to(DOVES.x + x);
      birds.dispose();
      return vi.mocked(playWings).mock.calls.length;
    };
    expect([41, 15, 80].map(run)).toEqual([1, 0, 0]);
  });
  it('gather at dusk and at no other hour, nor in a storm', () => {
    expect([0, 0.25, 0.4, 0.6, 0.9].map((day) => dusk(day, 0))).toEqual([0, 0, 0, 0, 0]);
    expect(dusk(0.48, 0)).toBe(1); expect(dusk(0.48, 0.8)).toBe(0);
  });
  it('have a body few triangles make', () => {
    // One that feeds is looked at from two steps off, and there are never more than a hundred and thirty of them; of the sky's there are fifteen hundred.
    for (const [g, most] of [[nearBird(), 380], [skyBird(), 40]] as const) {
      expect(g.index!.count / 3).toBeLessThanOrEqual(most);
      expect(Math.max(...g.index!.array)).toBe(g.getAttribute('position').count - 1);
    }
  });
});
