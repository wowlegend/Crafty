// questSpine.js — the story the Hearth's people tell (W3-B, the quest spine; plans/2026-10-28-crafty-brief-quest-spine.md),
// pure. Six beats, each offered and handed in by the villager who asks it, leading from the gate to the dragon. This is
// the one place the story's order lives: nothing else sequences it. The counter quests (QuestSystem.jsx QUEST_LIST) stay
// as optional bounties beside it.
//
// The record is { index, accepted, done }: the beat the story stands at (0..BEATS.length, the length when it is told),
// whether the player has taken it on, and whether its ask is met. It rides in the save's questState.spine.
import type { GameState, QuestSpine } from '../store/gameState.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import type { Line } from '../i18n/i18n.ts';

/** A beat with its lines (night/nightStrings.ts): one without words does not compile. */
export type BeatId<L = Line> = L extends `spine.${infer Id}.ask` ? Id : never;
/** The villager who gives a beat. */
export type Giver = 'guide' | 'smith' | 'healer' | 'merchant';
/** What meets a taken beat. */
export type BeatEvent = 'kill' | 'buy' | 'dawn' | 'shrine' | 'captain' | 'dragon';
/** What a beat may read of the world as it stands. */
export type SpineWorld = Partial<Pick<GameState, 'questState' | 'litShrines' | 'bossDefeated' | 'hearthLit' | 'hearthFlame'>>;
export interface Beat {
  readonly id: BeatId;
  readonly giver: Giver;
  readonly on: BeatEvent;
  readonly holds?: (world: SpineWorld) => boolean;
  readonly standing?: (world: SpineWorld) => boolean;
  readonly xp: number;
  readonly coins: number;
}

/** Whether the Hearth burns. */
const fireHeld = (world: SpineWorld) => world.hearthLit === true && (world.hearthFlame ?? 1) > 0;

/** The beats in order. `giver` is the villager's role (world/npcSpawn.js): guide is Old Pike, smith Mara, healer Sister
 *  Wren, merchant Bram. `on` is the game event that meets the ask once the beat is taken on, if `holds(world)` is true of
 *  the world then; `standing(world)` meets it from the world as it already is (a shrine lit before Pike asked counts). */
export const BEATS: readonly Beat[] = [
  { id: 'gate', giver: 'guide', on: 'kill', standing: (w) => (w.questState?.stats?.kills || 0) > 0, xp: 40, coins: 10 },
  { id: 'forge', giver: 'smith', on: 'buy', xp: 60, coins: 0 },
  { id: 'siege', giver: 'healer', on: 'dawn', holds: fireHeld, xp: 120, coins: 20 },
  { id: 'shrine', giver: 'guide', on: 'shrine', standing: (w) => (w.litShrines?.length || 0) > 0, xp: 120, coins: 30 },
  { id: 'captain', giver: 'merchant', on: 'captain', xp: 150, coins: 40 },
  { id: 'dragon', giver: 'guide', on: 'dragon', standing: (w) => !!w.bossDefeated, xp: 400, coins: 0 },
];

const FRESH = Object.freeze({ index: 0, accepted: false, done: false });

/** The beat the story stands at, or null once it is told. */
export function currentBeat(spine: Pick<QuestSpine, 'index'> | null | undefined): Beat | null {
  return (spine && BEATS[spine.index]) || null;
}

/**
 * A saved record made safe: an index outside 0..BEATS.length, or anything not a record, starts the story over; a save
 * written before the spine existed starts past the gate when its first_blood quest was claimed (the counter quest that
 * beat 1 replaces). `done` without `accepted` is not a state the story reaches, so it reads as not done.
 */
export function sanitizeSpine(saved: unknown, claimedQuestIds: unknown = []): QuestSpine {
  const raw = saved as Partial<QuestSpine> | null | undefined;
  if (raw && typeof raw === 'object' && raw.index !== undefined && Number.isInteger(raw.index) && raw.index >= 0 && raw.index <= BEATS.length) {
    const accepted = raw.index < BEATS.length && raw.accepted === true;
    return { index: raw.index, accepted, done: accepted && raw.done === true };
  }
  const claimed = Array.isArray(claimedQuestIds) ? claimedQuestIds : [];
  return claimed.includes('first_blood') ? { index: 1, accepted: false, done: false } : { ...FRESH };
}

/** What talking to the villager of `role` does to the story now: 'offer' (the beat is theirs to give), 'handIn' (theirs,
 *  taken on and met), 'wait' (theirs, taken on and not yet met), or null (not theirs, or the story is told). */
export function talkAction(spine: QuestSpine, role: string | undefined): 'offer' | 'handIn' | 'wait' | null {
  const beat = currentBeat(spine);
  if (!beat || beat.giver !== role) return null;
  if (!spine.accepted) return 'offer';
  return spine.done ? 'handIn' : 'wait';
}

/** The beat taken on; met at once when the world already meets it (`world` is the store's state). */
export function accept(spine: QuestSpine, world: SpineWorld = {}): QuestSpine {
  const beat = currentBeat(spine);
  if (!beat || spine.accepted) return spine;
  return { index: spine.index, accepted: true, done: !!beat.standing?.(world) };
}

/** The beat handed in: the story moves to the next, not yet offered. Only a met beat hands in. */
export function handIn(spine: QuestSpine): QuestSpine {
  if (!currentBeat(spine) || !spine.accepted || !spine.done) return spine;
  return { index: spine.index + 1, accepted: false, done: false };
}

/** The game event `event` ('kill', 'buy', 'dawn', 'captain') or a change in the world (event 'world', for the beats
 *  that stand on it) meets the taken beat that waits on it. The same record when nothing changes. */
export function onEvent(spine: QuestSpine, event: BeatEvent | 'world', world: SpineWorld = {}): QuestSpine {
  const beat = currentBeat(spine);
  if (!beat || !spine.accepted || spine.done) return spine;
  const met = event === 'world' ? !!beat.standing?.(world) : event === beat.on && (beat.holds?.(world) ?? true);
  return met ? { ...spine, done: true } : spine;
}

/** Whether a kill counts for the gate: a hostile of `mobType`, slain by the player. A passive animal or a villager is
 *  not a horror. */
export function isGateKill(mobType: string, source: string | null | undefined): boolean {
  const kind = MOB_TYPES[mobType];
  return source === 'player' && !!kind && mobType !== 'villager' && !kind.passive;
}
