// newWorld.ts — a new saved world beside the one in play: its slot, its name and the seed of its land. The switch to it
// saves the world in play and reloads into the new one (game/worldBoot.js), so nothing of the old one is carried or lost.
import { useGameStore } from '../store/useGameStore';
import { ROMAN } from './bossTier.js';
import { buildSaveData, savePosition } from './saveSchema.js';
import { deleteWorld, listWorlds, mintWorldId, renameWorld, writeWorld } from './worldSaves.js';
import { goToWorld } from './worldSwitch.js';

/** A land nobody chose: any seed a world may have (world/worldSeed.js), and never `not`. */
export function freshSeed(not?: number): number {
  const [a = 0, b = 0] = crypto.getRandomValues(new Uint32Array(2));
  return a === not ? b : a;
}

const PLACEHOLDER = /^Save_/;
/** `name`, or its next numeral when a world has it: Skyhold, Skyhold II, Skyhold III. */
export function nextName(name: string, taken: readonly string[]): string {
  const stem = name.replace(/ (?:[IVX]+|\d+)$/, '');
  if (!taken.includes(stem)) return stem;
  let n = 2;
  while (taken.includes(`${stem} ${ROMAN[n] ?? n}`)) n++;
  return `${stem} ${ROMAN[n] ?? n}`;
}

const names = (): string[] => listWorlds().map((w) => w.name);
/** The name the player gave the world in play, or null when an autosave named it. */
export function givenName(): string | null {
  const id = useGameStore.getState()._sessionWorldId;
  const name = listWorlds().find((w) => w.id === id)?.name;
  return typeof name === 'string' && name && !PLACEHOLDER.test(name) ? name : null;
}
/** The name the world in play is left under: its own, or `fallback` in place of an autosave's `Save_<time>`, which nobody
 *  could tell from another in the list. */
export const keptName = (fallback: string): string => givenName() ?? nextName(fallback, names());

/**
 * Make a world of day one in the land of `seed`, for a new character, and go to it. The world in play is saved first and
 * stays in Worlds, as `keep` (keptName). False when the browser would not store something: then the page stays.
 */
export function startWorld({ name, seed, keep }: { name: string; seed: number; keep: string }): boolean {
  const { getState, getInitialState } = useGameStore;
  const now = getState();
  if (now.gameStarted && !now.saveActiveWorld(savePosition(now))) return false;
  if (!givenName()) renameWorld(getState()._sessionWorldId, keep);
  const id = mintWorldId();
  const meta = { name: nextName(name, names()), created_at: new Date().toISOString(), is_owner: true };
  const made = writeWorld(id, meta, buildSaveData({ ...getInitialState(), worldSeed: seed }, { position: { x: 0, y: 18, z: 0 } }));
  if (made && goToWorld({ fresh: true, world: id })) return true;
  deleteWorld(id); // a slot this page cannot go to is not left in the list
  return false;
}
