import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { breakVoice } from '../audio/voicePick.ts';
import { BLOCK_ID } from './blockIds.ts';
import { mineAtHit } from './mineAtHit.ts';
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
