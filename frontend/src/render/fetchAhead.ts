// fetchAhead.ts: the files of what a player starts among, fetched into the browser's own store while the land is made and the card builds the
// first picture. The line stood idle for those eight seconds of a first visit, and the village's six megabytes were first asked for after them.
import { HEROES, useOwnHero } from '../game/heroes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { HUB_NPC_MODEL_URLS } from './characterModels.ts';

const HERO = import.meta.glob<string>('./models/hero-*.glb', { query: '?url', import: 'default', eager: true });
const VILLAGE = import.meta.glob<string>(['./models/building-*.glb', '!./models/building-chest.glb'], { query: '?url', import: 'default', eager: true });
/** Farther than this from its fire a player who comes back will want something else first, metres. */
const HOME_M = 200;
/** Files under way at once: what the land asks for meanwhile goes before them. */
const LANES = 3;

/** What a player who wakes at `at`, or a new one, sees first. */
export function firstFiles(at: { x: number; z: number } | null | undefined, hero: number): string[] {
  const home = !at || Math.hypot(at.x - HUB_FIRE.x, at.z - HUB_FIRE.z) < HOME_M;
  return [...(home ? [...Object.values(VILLAGE), ...Object.values(HUB_NPC_MODEL_URLS)] : []), HERO[`./models/hero-${HEROES[hero]!.id}.glb`]!];
}

export function fetchAhead(get: typeof fetch = fetch) {
  const files = firstFiles(useGameStore.getState().resumeSpawn, useOwnHero.getState().hero);
  const next = async (): Promise<void> => {
    const file = files.shift();
    if (!file) return;
    try { await (await get(file, { priority: 'low' })).blob(); } catch { /* whoever needs it asks again, and says so */ }
    return next();
  };
  for (let i = 0; i < LANES; i++) void next();
}
