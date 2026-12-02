// creatureChunk.js — the creature roster's chunk: its types, words and evolution rules, which the boot bundle does not
// carry (scripts/ci/bundle-budget.mjs). creatures/creatureLoader.js fetches it once the world is built, as the night's.
import { registerCreatureTypes, creatureForSpawn } from '../game/creatures.js';
import { CREATURE_STRINGS } from '../i18n/creatureStrings.js';
import { mergeStrings } from '../night/nightStrings.js';
import { installCreatureEvolution } from '../world/creatureEvolution.js';
import { CreatureBody } from '../render/CreatureBody.jsx';
import { setCreatureBody } from '../render/creatureBodySlot.js';
import { makeCreatureSkillRunner } from './creatureSkillRunner.js';
import { installStarterOffer } from './starterOffer.js';
import { legendCrest } from '../render/legendCrests.js';
import { CreatureParade } from '../render/CreatureParade.jsx';

let installed = false;

/**
 * Add the roster to the game: its MOB_TYPES entries, its body for MobModel, its lines in each locale, its evolution
 * rules, and the spawner's creature pick, the squad's skill step, the legendaries' crests and the title's parade on the store, then mark the store creaturesReady
 * (world/squadPersistence.js places a loaded squad's creatures then), and offer a world with no creature its first one.
 * Installs once; a second call only returns the marker.
 * @param {{ getState: () => object, setState: (p: object) => void, subscribe: (fn: (s: object) => void) => () => void }} store
 */
export function installCreatures(store) {
  if (!installed) {
    installed = true;
    setCreatureBody(CreatureBody);
    registerCreatureTypes();
    mergeStrings(CREATURE_STRINGS);
    installCreatureEvolution(store);
    store.setState({ creatureSpawn: creatureForSpawn, creatureSkillStep: makeCreatureSkillRunner(store), legendCrest, creatureParade: CreatureParade, creaturesReady: true });
    installStarterOffer(store);
  }
  return { chunk: 'crafty:creature-chunk' };
}
