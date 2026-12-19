import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { applyLean, holdLean, LEAN_PART } from './leanScene.js';

function world() {
  const scene = new THREE.Scene();
  const named = (name) => { const m = new THREE.Mesh(); m.name = name; scene.add(m); return m; };
  return {
    scene,
    trees: named('trees-oak'),
    far: named('far-field'),
    horizon: named('far-horizon'),
    landmarks: named('landmark-field'),
    ground: named('chunk'),
    mob: named('mob-husk'),
    farther: named('far-field-edge'),
  };
}

afterEach(() => vi.useRealTimers());

describe('leanScene', () => {
  it('hides the trees, the far field, the horizon and the landmarks, and nothing a rules spec reads', () => {
    const w = world();
    const renderer = { shadowMap: { autoUpdate: true } };
    expect(applyLean(w.scene, renderer)).toEqual({ hidden: 4, shadowsFrozen: true });
    expect([w.trees, w.far, w.horizon, w.landmarks].map((m) => m.visible)).toEqual([false, false, false, false]);
    expect([w.ground, w.mob, w.farther].map((m) => m.visible)).toEqual([true, true, true]);
    expect(renderer.shadowMap.autoUpdate).toBe(false);
    expect(LEAN_PART.test('trees-')).toBe(true);
  });

  it('keeps hiding what mounts after it was asked, on one timer', () => {
    vi.useFakeTimers();
    const w = world();
    const renderer = { shadowMap: { autoUpdate: true } };
    expect(holdLean(w.scene, renderer, 1000).hidden).toBe(4);
    const timer = w.scene.userData.leanTimer;
    holdLean(w.scene, renderer, 1000);
    expect(w.scene.userData.leanTimer).toBe(timer);
    const late = new THREE.Mesh();
    late.name = 'trees-pine';
    w.scene.add(late);
    vi.advanceTimersByTime(1000);
    expect(late.visible).toBe(false);
    clearInterval(timer);
  });

  it('a renderer with no shadow map is left as it is', () => {
    const w = world();
    expect(applyLean(w.scene, {})).toEqual({ hidden: 4, shadowsFrozen: false });
  });
});
