// night.js — the root of the First Night's own chunk (W3-A task script, U1): the night's code that nothing needs before
// the world is built rides here, so it costs the boot chunk nothing. night/nightLoader.js fetches it once the world is
// built and calls installNight once. Named for the chunk it roots: a root called index.js names its chunk
// index-<hash>.js, which scripts/ci/bundle-budget.mjs cannot tell from the boot chunk.
import { NIGHT_STRINGS, mergeStrings } from './nightStrings.js';
import { registerVoices } from '../SoundManager.jsx';
import { startSiegeDirector } from './siegeRun.js';
import { makeGroupPlacer } from './groupPlacement.js';
import { runKindle } from './kindle.js';
import { relightHearth } from './hearthFlame.js';
import { startDawnPayoff } from './dawnPayoff.js';
import { useGameStore } from '../store/useGameStore';
import { mobsQuery } from '../ecs/world';
import { Vector3 } from 'three';

// The night's synth voices, registered into the sound bank when the chunk installs; S1 adds its windup voices here. The
// night's lines live beside their merge, in night/nightStrings.js.
const NIGHT_VOICES = {};

/** Install the night; called once per page by night/nightLoader.js. Returns the chunk's handle. */
export function installNight() {
  mergeStrings(NIGHT_STRINGS);
  registerVoices(NIGHT_VOICES);
  startSiegeDirector();
  // After the siege's own dawn handler, so the marchers it releases are free for the payoff's rout.
  startDawnPayoff({ store: useGameStore, mobs: () => mobsQuery.entities, later: (fn, ms) => setTimeout(fn, ms) });
  // The world's mobs arrive in groups from here on: the spawner hands its anchors to this placer. The cold Hearth's
  // kindle (input/talk.js awaits this chunk for it) puts its husks ahead of where the camera looks.
  useGameStore.setState({
    kindleHearth: () => {
      const dir = useGameStore.getState().gameCamera?.getWorldDirection?.(new Vector3());
      return runKindle({ store: useGameStore, forward: { x: dir?.x ?? 0, z: dir?.z ?? -1 } });
    },
    relightHearth: () => relightHearth(useGameStore),
    ambientGroups: makeGroupPlacer({
      getState: useGameStore.getState,
      spawn: (...args) => useGameStore.getState().spawnMob?.(...args) ?? null,
      mobs: () => mobsQuery.entities,
    }),
  });
  // The chunk's name, an inline literal only this chunk carries: scripts/ci/bundle-budget.mjs finds it here and nowhere
  // in the boot chunk.
  return { chunk: 'crafty:night-chunk' };
}
