// story.ts: the quests and the road through the story, the treasure in the wild, and the ears the quest log lends the rest of the game.
import type { Journal } from '../quests/journal.ts';
import type { Line } from '../i18n/i18n.ts';
import type { Teller } from '../missions/secrets/tales.ts';
import type { Flat, Triple } from '../types/place.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { ComponentType } from 'react';
import type { ChestKind } from '../drops/chestFind.ts';
import type { AddNotification, Published, QuestSpine, SetState, ShrineKey, Slice } from './gameState.ts';

export interface TreasureChest { id: number; position: Triple; kind: ChestKind; /** It is none, but one of these, asleep. */ bites?: 'lockjaw' | 'vaultmaw'; resolved?: boolean; shrine?: boolean; shrineKey?: ShrineKey }
export interface StoryFields {
  /** The treasure in the wild, shut (drops/useTreasureChests.ts); `resolved` once the ground under it was known. */
  treasureChestsList: TreasureChest[];
  /** Those this player has opened, which stand there empty until they are out of sight. */
  chestsOpened: TreasureChest[];
  openNearbyChest: Published<() => unknown>;
  /** The Journal as it is saved (quests/journal.ts). */
  questState: Partial<Journal> | null;
  questSpine: QuestSpine | null;
  spineCard: { mode: 'offer' | 'done' | 'wait' | 'whole' | 'dark'; index: number; who?: string; at: number; /** A village story's teller, in place of a beat (missions/secrets/tales.ts). */ tale?: Teller } | null;
  /** What the story has to say when the player talks to `who`: it took the talk, or it has nothing. */
  spineTalk: Published<(role: NeighbourRole | undefined, who: string) => 'took' | null>;
  spineViews: { Card: ComponentType } | null;
  /** What a new player's first fight asks of them now, a dictionary key (night/firstFight.ts). */
  coach: Line | null;
  /** Where that is: a monster on its way, or what one dropped. */
  coachAt: (Flat & { foe: boolean }) | null;
  /** A new player's opening has begun, or cannot (night/opening.ts): the curtain before it is up (ui/Curtain.tsx). */
  opened: boolean;
  addNotification: AddNotification | null;
  onSpellCast: Published<() => void>;
  onSpellHit: Published<() => void>;
  onBlockPlace: Published<(blocks: number) => void>;
  onChestOpen: Published<() => void>;
  onPlayerDeath: Published<() => void>;
  onNightSurvived: Published<() => void>;
  onLevelChanged: Published<(level: number) => void>;
}
export interface StoryTakes {
  setQuestState: [journal: StoryFields['questState']];
}

export const story = (set: SetState) => ({
  // The quest log's own record, as it is saved: the log owns the working copy (quests/useQuestSystem.ts).
  questState: null,
  setQuestState: (qs) => set({ questState: qs }),
  // The spine's record (night/questSpine.ts), saved with it; the line its card shows; and what the night's chunk lends, null until it is in.
  questSpine: null,
  spineCard: null,
  spineTalk: null,
  spineViews: null,
  // The first fight's line (night/firstFight.ts).
  coach: null,
  coachAt: null,
  opened: false,
  // One list for as long as nothing in it changes, so no reader makes a new empty one of its own at every look.
  treasureChestsList: [],
  chestsOpened: [],
  openNearbyChest: null,

  // The quest log's ears, null until it mounts.
  addNotification: null,
  onSpellCast: null,
  onSpellHit: null,
  onBlockPlace: null,
  onChestOpen: null,
  onPlayerDeath: null,
  onNightSurvived: null,
  onLevelChanged: null,
}) satisfies Slice;
