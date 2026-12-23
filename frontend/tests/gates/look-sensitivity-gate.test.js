import { describe, it, expect, afterEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';

const DEFAULT = useGameStore.getState().lookSensitivity;
afterEach(() => useGameStore.setState({ lookSensitivity: DEFAULT }));

describe('look sensitivity — the setting itself (executed)', () => {
  const set = (v) => {
    useGameStore.getState().setLookSensitivity(v);
    return useGameStore.getState().lookSensitivity;
  };

  it('defaults to 1', () => {
    expect(DEFAULT).toBe(1);
  });

  it('clamps above 2.5 and below 0.3 (a slider cannot hand the camera an unusable value)', () => {
    expect(set(99)).toBe(2.5);
    expect(set(-5)).toBe(0.3);
    // control: an in-range value passes through unchanged, so the clamp is not pinning everything to a
    // constant — which is exactly what `Math.max(2.5, Math.min(2.5, v))` would do while passing the two above
    expect(set(1.7)).toBe(1.7);
  });

  it('falls back to 1 on garbage rather than writing NaN into the camera math', () => {
    expect(set('not a number')).toBe(1);
    expect(set(undefined)).toBe(1);
    expect(set(0)).toBe(1); // `Number(0) || 1` — 0 is falsy, so it takes the fallback, NOT the 0.3 floor
  });
});

