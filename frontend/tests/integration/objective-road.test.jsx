// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import { ObjectiveTracker } from '../../src/HUD.jsx';
import { GameMethods } from '../../src/GameMethods';
import { useGameStore } from '../../src/store/useGameStore';
import { claimHudTick, emitHudTick } from '../../src/ui/hudTicker.js';

let release = null;
beforeEach(() => {
  release = claimHudTick();
  // A shrine reached: with no mission on the road the objective is the Blight Heart.
  useGameStore.setState({ gameCamera: { matrixWorld: new THREE.Matrix4() }, playerPosition: { x: 0, y: 60, z: 0 }, reachedShrines: ['0_0'] });
});
afterEach(() => { cleanup(); release(); });
const tick = () => act(() => { emitHudTick(0); });
const mount = () => ({ root: render(<ObjectiveTracker />).getByTestId('objective-tracker') });

describe('the objective line follows the one road', () => {
  const says = (root) => (root.style.display === 'none' ? null : root.textContent);
  let clock = 1000;
  /** A tick once the road has been asked for afresh. */
  const later = () => { clock += 1000; tick(); };
  beforeEach(() => { vi.spyOn(performance, 'now').mockImplementation(() => clock); });
  afterEach(() => { vi.restoreAllMocks(); delete GameMethods.mission; useGameStore.setState({ bossTier: 0, bossDefeated: false }); });

  it('the mission heard of leads, then the dragon, then nothing once it has fallen', () => {
    let road = null;
    GameMethods.mission = { road: () => road };
    const { root } = mount();
    later();
    expect(says(root), 'a mission nobody has heard of is no goal yet').toMatch(/Blight Heart/);
    road = { id: 'bell', at: { x: 0, z: -120 } };
    later();
    expect(says(root)).toMatch(/mission\.bell\.title.*120/);
    road = { id: 'pup', at: null };
    later();
    expect(says(root), 'on a trail nothing points, least of all somewhere else').toBe(null);
    road = null;
    later();
    expect(says(root)).toMatch(/Blight Heart/);
    act(() => useGameStore.setState({ bossTier: 1, bossDefeated: true }));
    later();
    expect(says(root)).toBe(null);
    road = { id: 'pup', at: { x: 0, z: 40 } };
    later();
    expect(says(root)).toMatch(/mission\.pup\.title/);
  });
});
