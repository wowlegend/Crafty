// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { ecs } from '../ecs/world.ts';
import { clearPlayerPoint, setPlayerPoint } from '../game/playerPoint.ts';
import { HUB_NPCS, makeNpcEntity } from '../world/npcSpawn.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { worldNow } from '../game/worldClock.ts';
import { actNear, talk, talkToNearest } from './talk.ts';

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

it('a press that comes to nothing says why: the first fight comes first, a fire waits for the fight to end, or nobody is there', () => {
  const smith = makeNpcEntity(HUB_NPCS.find((n) => n.role === 'smith')!, 1, 51);
  ecs.add(smith);
  let clock = performance.now();
  const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
  const said: string[] = [];
  const press = () => { clock += 2000; talk(S()); return said.at(-1); };
  const stand = (x: number, z: number) => { setPlayerPoint({ x, y: 52, z }); useGameStore.setState({ gameCamera: new PerspectiveCamera(), addNotification: (line: unknown) => { said.push(String(line)); } }); };
  try {
    stand(smith.position.x, smith.position.z + 1.5);
    useGameStore.setState({ coach: 'coach.pack' });
    expect(press()).toMatch(/line at the top/);
    ecs.clear();
    expect(press()).toMatch(/Nobody near/);
    stand(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + 1);
    useGameStore.setState({ coach: null, hearthLit: true, hearthFlame: 0, lastHurtAt: worldNow() });
    expect(actNear(S()), 'a thumb has no button to be told by').toEqual({ act: 'kindle' });
    expect(press()).toMatch(/light the Hearth/);
  } finally { now.mockRestore(); }
});
