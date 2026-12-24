// fetchAhead.ts: the files of what a player starts among, fetched into the browser's own store while the land is made and the card builds the
// first picture. The line stood idle for those eight seconds of a first visit, and the village's six megabytes were first asked for after them.
import { HEROES, useOwnHero } from '../game/heroes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { HUB_FIRE } from '../world/hubLayout.ts';
import { HUB_NPC_MODEL_URLS } from './characterModels.ts';
import { rangeFile } from './rangeLook.ts';

const HERO = import.meta.glob<string>('./models/hero-*.glb', { query: '?url', import: 'default', eager: true });
const VILLAGE = import.meta.glob<string>(['./models/building-*.glb', '!./models/building-chest.glb'], { query: '?url', import: 'default', eager: true });
/** Farther than this from its fire a player who comes back will want something else first, metres. */
const HOME_M = 200;
/** Files under way at once: what the land asks for meanwhile goes before them. */
const LANES = 3;

/** What a player who wakes at `at`, or a new one, sees first: the mountains, which are seen from everywhere, then the village. */
export function firstFiles(at: { x: number; z: number } | null | undefined, hero: number): string[] {
  const home = !at || Math.hypot(at.x - HUB_FIRE.x, at.z - HUB_FIRE.z) < HOME_M;
  return [rangeFile('paint'), rangeFile('light'), rangeFile('seams'), ...(home ? [...Object.values(VILLAGE), ...Object.values(HUB_NPC_MODEL_URLS)] : []), HERO[`./models/hero-${HEROES[hero]!.id}.glb`]!];
}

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
}
/** The file at `url` where it is on its way or here already, given once. */
export function takeAhead(url: string): Promise<ArrayBuffer | null> | null {
  left = left.filter((f) => f !== url);
  const one = coming.get(url) ?? null;
  coming.delete(url);
  return one;
}
