// characterModels.ts: which character wears which model of the cast (scripts/art/sculpt), and the shared load. This is all of it
// that loads at boot: the body, its animation and three's GLTFLoader are one chunk, fetched with the first model. One with no
// model, or whose model failed, keeps the box.
import type { ComponentType } from 'react';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Motion } from '../motion/pack.ts';
import type { Ally, Mob } from '../ecs/entity.ts';
import type { Neighbour } from '../world/npcSpawn.ts';
import type { HybridId } from '../game/hybrids.ts';
import smithUrl from './models/hub-smith.glb?url';
import merchantUrl from './models/hub-merchant.glb?url';
import guideUrl from './models/hub-guide.glb?url';
import healerUrl from './models/hub-healer.glb?url';
import childUrl from './models/hub-kid.glb?url';
import motherUrl from './models/hub-mother.glb?url';
import fatherUrl from './models/hub-father.glb?url';
import bonepickerUrl from './models/mob-bonepicker.glb?url';
import emberhuskUrl from './models/mob-emberhusk.glb?url';
import oxUrl from './models/mob-ox.glb?url';
import boarUrl from './models/mob-boar.glb?url';
import duskhoundUrl from './models/mob-duskhound.glb?url';
import dreadweaverUrl from './models/mob-dreadweaver.glb?url';
import bonehideUrl from './models/mob-bonehide.glb?url';
import grimhoundUrl from './models/mob-grimhound.glb?url';
import marrowspinnerUrl from './models/mob-marrowspinner.glb?url';
import huskUrl from './models/mob-husk.glb?url';
import mossbruteUrl from './models/mob-mossbrute.glb?url';
import gloamUrl from './models/boss-gloam.glb?url';
import siltwardenUrl from './models/mob-siltwarden.glb?url';
import skitterlingUrl from './models/mob-skitterling.glb?url';
import spiderUrl from './models/mob-spider.glb?url';
import stormPupUrl from './models/pet-storm-pup.glb?url';
import stormYouthUrl from './models/pet-storm-youth.glb?url';
import stormGrownUrl from './models/pet-storm-grown.glb?url';
import stormMotherUrl from './models/pet-storm-mother.glb?url';
import catUrl from './models/pet-cat.glb?url';
import henUrl from './models/hub-hen.glb?url';
import settlerAUrl from './models/mob-settler-a.glb?url';
import settlerBUrl from './models/mob-settler-b.glb?url';
import settlerCUrl from './models/mob-settler-c.glb?url';
import settlerDUrl from './models/mob-settler-d.glb?url';
import golemUrl from './models/form-golem.glb?url';
import { heartUrl } from './heartUrl.ts';
import { settlerOf } from '../utils/settlerOf.ts';
import type { Rank } from '../utils/turns.ts';
import { askAgain } from '../utils/askAgain.ts';

/** The model of each hub NPC role (world/npcSpawn.ts HUB_NPCS) that has one. */
export const HUB_NPC_MODEL_URLS: Readonly<Record<Neighbour['role'], string>> = {
  smith: smithUrl, merchant: merchantUrl, guide: guideUrl, healer: healerUrl,
};

/** The model of each mob type (game/mobTypes.ts MOB_TYPES) that has one. */
export const MOB_MODEL_URLS: Readonly<Partial<Record<string, string>>> = {
  skeleton: bonepickerUrl, zombie: huskUrl, emberhusk: emberhuskUrl, moss_brute: mossbruteUrl, duskhound: duskhoundUrl,
  cow: oxUrl, pig: boarUrl, spider: spiderUrl, skitterling: skitterlingUrl,
};

/** What two bound monsters are braided into (game/hybrids.ts). */
export const HYBRID_MODEL_URLS: Readonly<Record<HybridId, string>> = {
  dreadweaver: dreadweaverUrl, bonehide_bulwark: bonehideUrl, grimhound: grimhoundUrl, marrowspinner: marrowspinnerUrl,
};

/** The body of each creature that can be befriended (game/creatureRoster.ts), by its type. */
export const CREATURE_MODEL_URLS = Object.freeze(Object.fromEntries(Object.entries(
  import.meta.glob('./models/creature-*.glb', { query: '?url', import: 'default', eager: true }),
).map(([file, url]) => [file.slice('./models/creature-'.length, -'.glb'.length), url])));

/** The Sunken Bell's guardian (missions/bell/warden.ts), a brute by its rules; the mission loads it as you near the island. */
export const WARDEN_MODEL_URL = siltwardenUrl;

/** The Mirror Shrine's keeper (missions/mirror/run.ts), a duskhound by its rules; the mission loads it as its court opens. */
export const GLOAM_MODEL_URL = gloamUrl;

/** The storm hounds (pets/HoundBody.tsx): the pup at its three ages, and its mother. */
export const STORM_MODEL_URLS = { pup: stormPupUrl, youth: stormYouthUrl, grown: stormGrownUrl, mother: stormMotherUrl } as const;

/** The family's house (pets/VillageFamilyView.tsx): Tansy, and her mother and father. */
export const FAMILY_MODEL_URLS = { tansy: childUrl, fern: motherUrl, odo: fatherUrl } as const;

/** The village's small animals (pets/VillageAnimalsView.tsx). */
export const ANIMAL_MODEL_URLS = { cat: catUrl, hen: henUrl } as const;

/** The settlers met in the wild, each one of the four for life by its id. */
export const SETTLER_MODEL_URLS: readonly string[] = [settlerAUrl, settlerBUrl, settlerCUrl, settlerDUrl];

/**
 * The model URL for a mob entity: a hub neighbour by role, a wild mob by its type, a bound ally as what it was (CharacterBody washes it in the bind's
 * jade), and two braided into one as what they became.
 */
export function characterModelUrl(entity: Mob | Ally): string {
  if (entity.isNPC) return HUB_NPC_MODEL_URLS[entity.role as Neighbour['role']] ?? merchantUrl;
  if (entity.warden) return WARDEN_MODEL_URL;
  if (entity.keeper) return GLOAM_MODEL_URL;
  if (entity.hybridId) return HYBRID_MODEL_URLS[entity.hybridId as HybridId] ?? huskUrl;
  if (entity.missionOre) return heartUrl(golemUrl, String(entity.missionOre));
  if (entity.type === 'villager') return SETTLER_MODEL_URLS[settlerOf(entity.id)]!;
  return MOB_MODEL_URLS[entity.type] ?? CREATURE_MODEL_URLS[entity.type] ?? huskUrl;
}

/** A loaded model, the moves recorded for it where it has any, and the component that draws it, whose props are its own. */
export interface CharacterModel { gltf: GLTF; motion?: Motion | null; /** It goes on six legs or eight (render/crawling.ts). */ crawls?: boolean; Body: ComponentType<any> }
interface Load { model: CharacterModel | null; promise: Promise<CharacterModel | null> }
const cache = new Map<string, Load>();

const fetchModel = (url: string, rank?: Rank): Promise<CharacterModel> => askAgain(async () => (await import('./CharacterBody.tsx')).loadCharacter(url, rank));
/** A hero's, for loadCharacterModel: the player looks at their own back from the first moment. */
export const fetchHero = (url: string) => fetchModel(url, 'first');
/** The same while a recording plays over the page (night/recorded): it ends at the player's own hero, so theirs waits for no picture of the world. */
export const fetchHeroUnder = (url: string) => fetchModel(url, 'picture');

/** The loaded model at `url`, or null while it loads or after it failed. */
export function characterModel(url: string): CharacterModel | null {
  return cache.get(url)?.model ?? null;
}

/** Any that is here: what somebody wears whose own did not come. */
export const anyCharacterModel = (): CharacterModel | null => { for (const { model } of cache.values()) if (model?.motion && !model.crawls) return model; return null; };

/**
 * Load the model at `url` once for the session; every character drawing it shares the load. Resolves to the model,
 * or to null if it would not come (a warning); the next body that wants it asks anew.
 */
export function loadCharacterModel(url: string, load: (url: string) => Promise<CharacterModel> = fetchModel): Promise<CharacterModel | null> {
  let entry = cache.get(url);
  if (!entry) {
    const started: Load = { model: null, promise: Promise.resolve()
      .then(() => load(url))
      .then((model) => (started.model = model))
      .catch((err) => {
        console.warn(`[character] ${url} did not load`, err);
        cache.delete(url);
        return null;
      }) };
    entry = started;
    cache.set(url, entry);
  }
  return entry.promise;
}

/** @internal Tests only: forget every load. */
export function _resetCharacterModels() {
  cache.clear();
}
