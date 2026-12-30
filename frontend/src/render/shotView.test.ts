import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const clock = vi.hoisted(() => ({ t: 0 }));
vi.mock('../game/worldClock.js', async (orig) => ({ ...(await orig<object>()), worldNow: () => clock.t }));
import { useGameStore } from '../store/useGameStore';
import { setActive } from '../input/inputState.js';
import { gameIsUp, isInputLive } from '../input/inputLive.js';
import { film } from '../missions/shot.ts';
import { shotBegin, shotEnd } from './shotView.ts';

const at = (x: number) => ({ x, y: 2, z: 0 });
const S = () => useGameStore.getState();

describe('a filmed moment', () => {
  const camera = new THREE.PerspectiveCamera();
  beforeEach(() => { clock.t = 1000; setActive(true); camera.position.set(5, 6, 7); film([{ from: at(0), to: at(10), look: at(20), ms: 1000 }]); });
  afterEach(() => { useGameStore.setState({ missionShot: null }); setActive(false); });

  it('borrows the camera for the draw and gives it back', () => {
    clock.t += 500;
    shotEnd(camera);
    expect(camera.position.x).toBeCloseTo(5); expect(camera.position.y).toBe(2);
    shotBegin(camera);
    expect(camera.position.toArray()).toEqual([5, 6, 7]);
    clock.t += 600;
    shotEnd(camera);
    expect(S().missionShot).toBe(null);
    expect(camera.position.toArray()).toEqual([5, 6, 7]);
  });

  it('holds each cut still for a player who asked for less motion', () => {
    useGameStore.setState({ reducedMotion: true });
    const seen = [100, 400, 400].map((ms) => { clock.t += ms; shotEnd(camera); const { x } = camera.position; shotBegin(camera); return x; });
    useGameStore.setState({ reducedMotion: false });
    expect(seen).toEqual([10, 10, 10]);
  });

  it('leaves the world running and the player out of reach, their hands still', () => {
    expect(gameIsUp(S(), true)).toBe(true);
    expect(isInputLive(S(), true)).toBe(false);
    const { playerHealth } = S();
    S().damagePlayer(5, 'test');
    expect(S().playerHealth).toBe(playerHealth);
  });

  it('ends when the game is paused under it, or the pause menu could not be seen', () => {
    setActive(false);
    shotEnd(camera);
    expect(S().missionShot).toBe(null);
  });
});
