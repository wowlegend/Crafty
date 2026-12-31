// fetchAhead.ts: the files of what a player starts among, fetched into the browser's own store while the land is made and the card builds the
// first picture. The line stood idle for those eight seconds of a first visit, and the village's six megabytes were first asked for after them.
import { HEROES, useOwnHero } from '../game/heroes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { fetchHeroUnder, HUB_NPC_MODEL_URLS, loadCharacterModel } from './characterModels.ts';
import { unpackerAhead } from './modelDecoder.ts';
import { rangeFile } from './small.ts';
import { modelFile } from './smallModels.ts';

const HERO = import.meta.glob<string>('./models/hero-*.glb', { query: '?url', import: 'default', eager: true });
const VILLAGE = import.meta.glob<string>(['./models/building-*.glb', '!./models/building-chest.glb'], { query: '?url', import: 'default', eager: true });
const heroFile = (hero: number) => HERO[`./models/hero-${HEROES[hero]!.id}.glb`]!;
/** Farther than this from its fire a player who comes back will want something else first, metres. */
const HOME_M = 200;
/** Files under way at once: what the land asks for meanwhile goes before them. */
const LANES = 3;

type At = { x: number; z: number } | null | undefined;
/** Whether a player who wakes at `at`, or a new one, has the village before them. */
export const wakesAtHome = (at: At) => !at || Math.hypot(at.x - HUB_FIRE.x, at.z - HUB_FIRE.z) < HOME_M;
/** What they see first: the mountains, which are seen from everywhere, then the village, the hero and its people. */
export function firstFiles(at: At, hero: number): string[] {
  return [rangeFile('paint'), rangeFile('light'), rangeFile('seams'), ...(wakesAtHome(at) ? Object.values(VILLAGE) : []), ...[heroFile(hero), ...(wakesAtHome(at) ? Object.values(HUB_NPC_MODEL_URLS) : [])].map((url) => modelFile(url))];
}

/** Under the recorded opening the hero is begun on as soon as their file has come. */
export const heroAhead = (hero: number) => { void loadCharacterModel(heroFile(hero), fetchHeroUnder); };

/** What is on its way, by its file, until whoever draws it takes it: asked for twice, Safari would bring it twice. */
const coming = new Map<string, Promise<ArrayBuffer | null>>();
let left: string[] = [];

/** `before`: files that go before all these. */
export function fetchAhead(before: readonly string[] = [], get: typeof fetch = fetch) {
  left = [...before, ...firstFiles(useGameStore.getState().resumeSpawn, useOwnHero.getState().hero)];
  const next = async (): Promise<void> => {
    const file = left.shift();
    if (!file) return;
    // One that is lost on the way is nothing here: whoever needs it asks again, and says so.
    const one = get(file, { priority: 'low' }).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    coming.set(file, one);
    await one;
    return next();
  };
  for (let i = 0; i < LANES; i++) void next();
  if (get === fetch) unpackerAhead();
}
/** The file at `url` where it is on its way or here already, given once. */
export function takeAhead(url: string): Promise<ArrayBuffer | null> | null {
  left = left.filter((f) => f !== url);
  const one = coming.get(url) ?? null;
  coming.delete(url);
  return one;
}
