// Narrative layer over the EXISTING QUEST_LIST (quests/list.ts) + the reach_shrine -> Blight-Heart
// spine. Pure data + helpers (no new quest SYSTEM): lore/giver fields + a re-theming map that turns
// generic chores ("Defeat 5 mobs") into frontier story beats, WITHOUT changing each quest's type/
// target (so the existing drivers + claim flow are untouched). The hub NPCs are the givers.
// This module declares no quest order: quest offering follows QUEST_LIST's own authoring order, which interleaves
// ore_heart / spellcaster / zombie_slayer / spider_hunter between the story beats (hunter, pilgrim, nightwatch,
// champion), and a second order here would contradict the real one. The LORE map below is what the game
// reads (loreFor / themedDescription).

import type { QuestId } from '../quests/list.ts';

const LORE: Readonly<Partial<Record<QuestId, { readonly giver: string; readonly lore: string }>>> = {
  hunter: { giver: 'Mara the Smith', lore: 'Five more, and I will forge you something worth carrying past the shrines.' },
  pilgrim: { giver: 'Old Pike the Warden', lore: 'Light the frontier shrine. Each one we reclaim weakens the Blight Heart at the edge of the world.' },
  nightwatch: { giver: 'Sister Wren', lore: 'When the sun falls the siege comes. Survive three nights and the outpost will trust you with the road.' },
  champion: { giver: 'Bram the Trader', lore: 'Clear the frontier of fifty horrors and the path to the Blight Heart lies open.' },
};

const THEMED: Readonly<Partial<Record<QuestId, string>>> = {
  hunter: 'Thin the frontier pack -- defeat 5',
  ore_heart: 'Beat the giant that guards a cave, and take its ore',
  spellcaster: 'Turn the old wardings on the horde -- land 10 spells',
  pilgrim: 'Walk the pilgrim road to a frontier shrine',
  nightwatch: 'Hold the wall through 3 nights of siege',
  champion: 'Break the frontier horde -- defeat 50',
};

export function loreFor(questId: string) { return LORE[questId as QuestId] || null; }
export function themedDescription(quest: { readonly id: string; readonly description?: string } | null | undefined): string { return (quest && THEMED[quest.id as QuestId]) || (quest && quest.description) || ''; }
