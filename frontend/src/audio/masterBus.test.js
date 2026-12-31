import { it, expect } from 'vitest';
import { createMasterBus } from './masterBus';

const set = {};
const node = (kind) => ({ kind, to: [], connect(dst) { this.to.push(dst.kind); }, frequency: { setValueAtTime() {} }, ...Object.fromEntries(['threshold', 'knee', 'ratio', 'attack', 'release'].map((p) => [p, { setValueAtTime(v) { set[p] = v; } }])) });

it('takes the world and the fight through the limiter to the speakers, and the soundtrack beside it', () => {
  const bus = createMasterBus({ currentTime: 0, destination: node('speakers'), createGain: () => node('gain'), createBiquadFilter: () => node('air'), createDynamicsCompressor: () => node('limiter') });
  expect([bus.world, bus.input, bus.air, bus.limiter, bus.music].map((n) => n.to)).toEqual([['gain'], ['air'], ['limiter'], ['speakers'], ['speakers']]);
  expect(set.ratio, 'a limiter, and no gentle hand').toBeGreaterThanOrEqual(20);
  expect(set.threshold).toBeLessThan(0);
});
