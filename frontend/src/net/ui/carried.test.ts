import { afterEach, describe, expect, it } from 'vitest';
import { useGameStore } from '../../store/useGameStore.tsx';
import { bodyYaw } from '../carry.ts';
import { makeCarried, stepCarried } from './carried.ts';

afterEach(() => { useGameStore.setState({ carries: null }); bodyYaw.clear(); });

describe('a friend on somebody\'s shoulders', () => {
  const f = { id: 2, x: 0, y: 0, z: 0, yaw: 0.4 };
  it('sits there, and turns with who carries them', () => {
    bodyYaw.set(1, 2);
    useGameStore.setState({ carries: { 1: 2 } });
    expect(stepCarried(makeCarried(), f, 0.016)).toMatchObject({ doing: 'ride', perched: true, yaw: 2 });
  });
  it('is on their own feet once let go', () => {
    expect(stepCarried(makeCarried(), f, 0.016)).toMatchObject({ doing: '', perched: false, yaw: 0.4 });
  });
});
