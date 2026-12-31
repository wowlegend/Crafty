// @vitest-environment jsdom
// What the HUD the game mounts says of danger: the mark of a blow on its way from behind, the flash of a wound and the side it
// came from, and near death the red edge and the heartbeat. Each piece has tests of its own, by itself; none would miss it here.
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { render, act, cleanup, screen } from '@testing-library/react';
import * as THREE from 'three';

const heard = vi.hoisted(() => []);
vi.mock('../../src/audio/SoundManager', () => ({
  SoundProvider: ({ children }) => children,
  useSounds: () => new Proxy({ musicEnabled: false, audioContext: null }, { get: (o, k) => (k in o ? o[k] : () => {}) }),
  useGameSounds: () => new Proxy({}, { get: (_, name) => () => { heard.push(name); } }),
}));
import { HUD } from '../../src/ui/HUD.tsx';
import { useGameStore } from '../../src/store/useGameStore';
import { ecs } from '../../src/ecs/world';
import { worldNow } from '../../src/game/worldClock.js';
import { setActive } from '../../src/input/inputState.js';
import { claimHudTick, emitHudTick } from '../../src/ui/hudTicker.js';
import { whenLoaded } from '../_support/whenLoaded.js';

const release = claimHudTick(), initial = useGameStore.getState();
afterEach(() => { cleanup(); setActive(false); useGameStore.setState(initial, true); });

it('a blow from behind is marked, a wound flashes from its side, and near death the edge beats and the heart is heard', async () => {
  const camera = new THREE.PerspectiveCamera(75, 1024 / 768, 0.1, 500);
  camera.position.set(0, 60, 0); camera.updateMatrixWorld();
  useGameStore.setState({ gameCamera: camera, gameStarted: true, isAlive: true, _spawnTime: 0, damageLockouts: {}, lastHitDir: null, playerPosition: [0, 60, 0], maxHealth: 100, playerHealth: 100 });
  const foe = ecs.add({ isMob: true, id: 'behind', type: 'zombie', position: new THREE.Vector3(0, 60, 4), health: 50, windupUntil: worldNow() + 60000, staggerUntil: 0 });
  render(<HUD isPointerLocked isWorldBuilt gameState={{ isAlive: true }} treasureChests={[]} bossSystem={{ bossActive: false }} />);
  await whenLoaded(() => screen.queryAllByTestId('windup-chevron'));
  act(() => { emitHudTick(0); });
  expect(screen.queryAllByTestId('windup-chevron').filter((n) => n.dataset.on === '1')).toHaveLength(1);
  ecs.remove(foe);
  act(() => setActive(true)); // in play: a paused heart is still

  const signs = () => ['hit-flash', 'hit-from', 'low-health'].filter((id) => screen.queryByTestId(id));
  expect(signs(), 'SETUP: red before any wound').toEqual([]);
  act(() => useGameStore.getState().damagePlayer(5, 'husk', { x: 6, y: 60, z: 0 }, 'husk-1'));
  expect(signs()).toEqual(['hit-flash', 'hit-from']);
  expect(heard).not.toContain('playHeartbeat');
  act(() => useGameStore.setState({ playerHealth: 8 }));
  expect(signs()).toContain('low-health');
  expect(heard).toContain('playHeartbeat');
  release();
});
