import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { breakVoice } from '../audio/voicePick.ts';
import { BLOCK_ID } from './blockIds.ts';
import { mineAtHit } from './mineAtHit.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { t } from '../i18n/i18n.ts';
import { liveBlocks } from '../game/saveSchema.ts';
import type { MissionDoor } from '../missions/types.ts';

afterEach(() => { delete GameMethods.mission; });

it('a mission\'s packed sand gives way with the sound of sand', async () => {
  GameMethods.mission = { ward: () => 'soft', softCells: () => [{ x: 1, y: 40, z: 1 }] } as Partial<MissionDoor> as MissionDoor;
  const playBreak = vi.fn();
  const taken = await mineAtHit({ hitPoint: new THREE.Vector3(1.5, 41, 1.5), normal: { x: 0, y: 1, z: 0 }, targetedX: 1, targetedY: 40, targetedZ: 1, targetCoords: '1_40_1' }, {
    post: () => {}, playBreak,
    editCells: ({ cells }, done) => done([0], [0], cells.map((c) => ({ ...c, blockType: BLOCK_ID.sand, color: '#C2B280' }))),
  });
  expect(taken).toBe(1);
  expect(playBreak.mock.calls.map(([, block]) => breakVoice(block))).toEqual(['blockBreak:sand']);
});

it('the bottom of the world is never dug: the press says so, and a hole that an old save has there closes', async () => {
  const post = vi.fn(), said = vi.fn(), was = useGameStore.getState().addNotification;
  useGameStore.setState({ addNotification: said, buildingMode: 'single' });
  const dig = (y: number) => mineAtHit({ hitPoint: new THREE.Vector3(1.5, y + 1, 1.5), normal: { x: 0, y: 1, z: 0 }, targetedX: 1, targetedY: y, targetedZ: 1, targetCoords: `1_${y}_1` }, { post, editCells: vi.fn() });
  expect([await dig(1), await dig(0)]).toEqual([1, 0]);
  expect(post).toHaveBeenCalledTimes(1);
  expect(said.mock.calls).toEqual([[t('deny.worldFloor'), 'warn']]);
  expect(liveBlocks([['1_0_1', 0], ['1_1_1', 0], ['0_0_-3', 0], ['2_0_1', 3], ['10_40_0', 0]]).map(([k]) => k)).toEqual(['1_1_1', '2_0_1', '10_40_0']);
  useGameStore.setState({ addNotification: was, worldBlocks: new Map() });
});
