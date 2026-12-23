// creatureChunk.ts — the creature roster's chunk: its types, words and evolution rules, which the boot bundle does not
// carry (scripts/ci/bundle-budget.mjs). creatures/creatureLoader.js fetches it once the world is built, as the night's.
import type { StoreApi } from 'zustand';
import type { GameState } from '../store/gameState.ts';
import { registerCreatureTypes, creatureForSpawn } from '../game/creatures.ts';
import { CREATURE_STRINGS } from '../i18n/creatureStrings.ts';
import { mergeStrings } from '../night/nightStrings.js';
import { installCreatureEvolution } from '../world/creatureEvolution.ts';
import { CreatureBody } from '../render/CreatureBody.tsx';
import { setCreatureBody } from '../render/creatureBodySlot.js';
import { makeCreatureSkillRunner } from './creatureSkillRunner.ts';
import { installStarterOffer } from './starterOffer.ts';
import { legendCrest } from '../render/legendCrests.js';

let installed = false;

/**
 * Add the roster to the game: its MOB_TYPES entries, its body for MobModel, its lines in each locale, its evolution
 * rules, and the spawner's creature pick, the squad's skill step and the legendaries' crests on the store, then mark the store creaturesReady
 * (world/squadPersistence.js places a loaded squad's creatures then), and offer a world with no creature its first one.
 * Installs once; a second call only returns the marker.
 */
export function installCreatures(store: StoreApi<GameState>) {
  if (!installed) {
    installed = true;
    setCreatureBody(CreatureBody);
    registerCreatureTypes();
    mergeStrings(CREATURE_STRINGS);
    installCreatureEvolution(store);
    store.setState({ creatureSpawn: creatureForSpawn, creatureSkillStep: makeCreatureSkillRunner(store), legendCrest, creaturesReady: true });
    installStarterOffer(store);
  }
  return { chunk: 'crafty:creature-chunk' };
}
