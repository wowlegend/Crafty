// DropsView.tsx: the drops in the scene (view.ts), a lazy chunk. It puts what others tell it in GameMethods: a body that fell, a thing taken.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { GameMethods } from '../GameMethods.ts';
import { registerVoices } from '../audio/SoundManager.jsx';
import { worldDelta } from '../game/worldClock.ts';
import { registerPooledLight } from '../render/lightPool.tsx';
import { useGameStore } from '../store/useGameStore.jsx';
import { pour } from './pour.ts';
import { watchFed } from './swallowed.ts';
import { makeDropsView } from './view.ts';
import { DROP_VOICES } from './voices.ts';

registerVoices(DROP_VOICES);

/** The models are asked for this long after the player is in the world: its own land and creatures come first. */
const FETCH_MS = 4000;

export default function DropsView() {
  const view = useMemo(makeDropsView, []);
  const playing = useGameStore((s) => s.gameStarted && s.isSpawnChunkLoaded);
  useEffect(() => {
    GameMethods.spawnLootPop = view.taken;
    GameMethods.spawnWispPop = view.breathed;
    GameMethods.spawnDeathFx = view.leaves;
    GameMethods.pour = pour;
    const offs = view.lights.map(registerPooledLight);
    return () => {
      for (const off of offs) off();
      for (const k of ['spawnLootPop', 'spawnWispPop', 'spawnDeathFx', 'pour'] as const) delete GameMethods[k];
      view.dispose();
    };
  }, [view]);
  useEffect(() => { const timer = setInterval(watchFed, 200); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (!playing || view.goods.ready) return undefined;
    const timer = setTimeout(() => { view.goods.fetch().catch((e: unknown) => console.warn('[drops] the models did not load', e)); }, FETCH_MS);
    return () => clearTimeout(timer);
  }, [playing, view]);
  useFrame(({ camera }, dt) => view.step(worldDelta(dt), camera));
  return <primitive object={view.group} />;
}
