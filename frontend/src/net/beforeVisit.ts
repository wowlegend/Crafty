/**
 * The host's world as it stood when friends came in. What they dig is in its save within seconds, so without this a house
 * pulled down is gone for good. The World Manager offers to put it back.
 */
import { dropWorldCopy, keepWorldCopy, listWorlds, readWorld, worldCopy, writeWorld } from '../game/worldSaves.js';
import type { SaveData } from '../game/saveSchema.ts';
import { homeSave } from './guestSave.ts';

/** A friend whose connection drops, or a world closed and opened again, is still the same visit: the copy from its start is
 *  the one worth having. */
const SAME_VISIT_MS = 3 * 60 * 60_000;

/** Keep world `id` as `save` has it, as the first friend is let in. */
export function keepBeforeVisit(id: string, save: SaveData, now = Date.now()) {
  const kept = worldCopy();
  if (kept?.id === id && now - Date.parse(kept.at) < SAME_VISIT_MS) return;
  const { world_data, chests, game_state, progression, player_data } = save;
  keepWorldCopy({ id, at: new Date(now).toISOString(), world_data, chests, game_state, progression, player_data: { position: player_data.position } });
}

/** Which world is kept as it was before a visit, and since when (ISO), or null for none. */
export function keptBeforeVisit(): { id: string; at: string } | null {
  const kept = worldCopy();
  return kept && { id: kept.id, at: kept.at };
}

/**
 * Put world `id` back as it was before the visit: its land, what was built, its chests, its shrines and its nights. The
 * player keeps the character, the bag and the quests its save holds now. Returns whether it was written.
 */
export function putBackBeforeVisit(id: string): boolean {
  const kept = worldCopy(), save = readWorld(id), entry = listWorlds().find((w: { id: string }) => w.id === id);
  if (kept?.id !== id || !save || !entry) return false;
  const { id: _, ...meta } = entry;
  const saved_at = new Date().toISOString();
  if (!writeWorld(id, { ...meta, saved_at }, { ...homeSave(kept, save), saved_at })) return false;
  dropWorldCopy();
  return true;
}
