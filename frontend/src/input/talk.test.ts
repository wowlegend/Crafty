// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { ecs } from '../ecs/world.ts';
import { clearPlayerPoint, setPlayerPoint } from '../game/playerPoint.ts';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { actNear, talkToNearest } from './talk.ts';

const S = () => useGameStore.getState();
afterEach(() => { clearPlayerPoint(); ecs.clear(); useGameStore.setState(useGameStore.getInitialState(), true); });

// In a beast form the camera stands 4.5 m behind the body, past the reach of a word.
it('a beast talks to who stands before it, not to who stands behind its back', () => {
  const smith = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'smith')!, 1, 51);
  ecs.add(smith);
  const { x, y, z } = smith.position;
  const stand = (metres: number) => {
    setPlayerPoint({ x, y: y + 1, z: z + metres });
    const camera = new PerspectiveCamera();
    camera.position.set(x, y + 3, z + metres + 4.5);
    useGameStore.setState({ gameCamera: camera });
  };
  stand(2);
  expect(actNear(S())).toMatchObject({ act: 'talk', role: 'smith' });
  expect(talkToNearest(S())).toBe('forge');
  stand(-5);
  expect(actNear(S())?.act).not.toBe('talk');
});
