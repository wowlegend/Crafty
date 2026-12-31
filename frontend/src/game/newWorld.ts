// newWorld.ts — a new saved world beside the one in play: its slot, its name and the seed of its land. The switch to it
// saves the world in play and reloads into the new one (game/worldBoot.js), so nothing of the old one is carried or lost.
import { useGameStore } from '../store/useGameStore';
import { ROMAN } from './bossTier.ts';
import { buildSaveData, savePosition } from './saveSchema.ts';
import { deleteWorld, listWorlds, mintWorldId, renameWorld, writeWorld } from './worldSaves.js';
import { goToWorld } from './worldSwitch.ts';

const PLACEHOLDER = /^Save_/;
/** `name`, or the next numeral nobody has where a world is called that: Skyhold, Skyhold II, Skyhold III; Area 52 after Area 51. */
export function nextName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  const [, before, last = ''] = /^(.+) ([IVX]+|\d{1,6})$/.exec(name) ?? [];
  const digits = /\d/.test(last), own = digits ? Number(last) : ROMAN.indexOf(last);
  const stem = own > 0 ? before : name;
  for (let n = Math.max(own, 1) + 1; ; n++) {
    const next = `${stem} ${digits && own > 0 ? n : ROMAN[n] ?? n}`;
    if (!taken.includes(next)) return next;
  }
}

const names = (): string[] => listWorlds().map((w) => w.name ?? '');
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
 * stays in Worlds, as `keep` (keptName). `landKept`: this land was never carved, and is not to be now (world/worldMint.ts). False when the browser would not store something: then the page stays.
 */
export function startWorld({ name, seed, landKept = false, keep }: { name: string; seed: number; landKept?: boolean; keep: string }): boolean {
  const { getState, getInitialState } = useGameStore;
  const now = getState();
  if (now.gameStarted && !now.saveActiveWorld(savePosition(now))) return false;
  const mine = getState()._sessionWorldId;
  if (mine && !givenName()) renameWorld(mine, keep);
  const id = mintWorldId();
  const meta = { name: nextName(name, names()), created_at: new Date().toISOString(), is_owner: true };
  const made = writeWorld(id, meta, buildSaveData({ ...getInitialState(), worldSeed: seed, landKept }, { position: { x: 0, y: 18, z: 0 } }));
  if (made && goToWorld({ fresh: true, world: id }) === null) return true;
  deleteWorld(id); // a slot this page cannot go to is not left in the list
  return false;
}
