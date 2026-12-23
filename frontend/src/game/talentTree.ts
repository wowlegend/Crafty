/**
 * talentTree.js — the four Aspect talent trees (data), their limits, exclusivity, respec, and the load-time refund of
 * ranks the trees no longer allow. Pure (no React/store/THREE).
 *
 * Every node changes how its Aspect's verb plays (DECISIONS 2026-10-28 W1-H item 6). A root node unlocks the verb and
 * carries no `mod`; every other node carries one `mod` in the vocabulary game/verbMods.js folds (`{ key, add }` per
 * rank), the same one relics use. No node adds a stat: damage, health and mana come from the level.
 *
 * Shape per tree: a root with no prerequisite (a level-2 player can take one), modifier nodes behind it, and two
 * capstones behind one of those that exclude each other. Its words are `talent.<id>` and `talent.<id>.what`
 * (i18n/menuStrings.js), `{n}` in them the mod's `add`; its picture is the page's (ui/SpellUpgradePanel.jsx).
 */
import { ENDURANCE_SEC_PER_RANK } from './beastTransform.ts';
import { SNARE_ARC } from './soulbind.ts';
import type { VerbMod } from './verbMods.ts';

const TREES = [
  {
    aspect: 'voidhand',
    nodes: [
      { id: 'voidhand_grasp', limit: 1, prereq: null },
      { id: 'voidhand_twin', limit: 1, prereq: 'voidhand_grasp', mod: { key: 'grabThrows', add: 1 } },
      { id: 'voidhand_reach', limit: 2, prereq: 'voidhand_grasp', mod: { key: 'holdSec', add: 4 } },
      { id: 'voidhand_singularity', limit: 1, prereq: 'voidhand_twin', excludes: 'voidhand_horizon', mod: { key: 'slamRadius', add: 1.5 } },
      { id: 'voidhand_horizon', limit: 1, prereq: 'voidhand_twin', excludes: 'voidhand_singularity', mod: { key: 'holdSec', add: 8 } },
    ],
  },
  {
    aspect: 'wildheart',
    nodes: [
      { id: 'wildheart_roar', limit: 1, prereq: null },
      { id: 'wildheart_endurance', limit: 3, prereq: 'wildheart_roar', mod: { key: 'roarSec', add: ENDURANCE_SEC_PER_RANK } },
      { id: 'wildheart_apex', limit: 1, prereq: 'wildheart_endurance', excludes: 'wildheart_untamed', mod: { key: 'beastMeleeMult', add: 0.25 } },
      { id: 'wildheart_untamed', limit: 1, prereq: 'wildheart_endurance', excludes: 'wildheart_apex', mod: { key: 'roarSec', add: 8 } },
    ],
  },
  {
    aspect: 'soulbind',
    nodes: [
      { id: 'soulbind_snare', limit: 1, prereq: null },
      { id: 'soulbind_wide', limit: 1, prereq: 'soulbind_snare', mod: { key: 'snareArc', add: SNARE_ARC } },
      { id: 'soulbind_pack', limit: 1, prereq: 'soulbind_snare', mod: { key: 'squadCap', add: 1 } },
      { id: 'soulbind_communion', limit: 1, prereq: 'soulbind_wide', excludes: 'soulbind_bulwark', mod: { key: 'snareHpFrac', add: 0.2 } },
      { id: 'soulbind_bulwark', limit: 1, prereq: 'soulbind_wide', excludes: 'soulbind_communion', mod: { key: 'squadCap', add: 1 } },
    ],
  },
  {
    aspect: 'elemancer',
    nodes: [
      { id: 'elemancer_imbue', limit: 1, prereq: null },
      { id: 'elemancer_chain', limit: 2, prereq: 'elemancer_imbue', mod: { key: 'imbueChain', add: 1 } },
      { id: 'elemancer_conflux', limit: 1, prereq: 'elemancer_chain', excludes: 'elemancer_wildfire', mod: { key: 'zoneRadiusMult', add: 0.5 } },
      { id: 'elemancer_wildfire', limit: 1, prereq: 'elemancer_chain', excludes: 'elemancer_conflux', mod: { key: 'imbueChain', add: 2 } },
    ],
  },
] as const;

export type TalentId = (typeof TREES)[number]['nodes'][number]['id'];
export interface TalentNode {
  readonly id: TalentId;
  /** The ranks it takes. */
  readonly limit: number;
  readonly prereq: TalentId | null;
  /** The rival capstone this one closes. */
  readonly excludes?: TalentId;
  readonly mod?: VerbMod;
}
/** The ranks taken, by talent. */
export type Ranks = Partial<Record<TalentId, number>>;
export const ASPECT_TREES: readonly { readonly aspect: (typeof TREES)[number]['aspect']; readonly nodes: readonly TalentNode[] }[] = TREES;

/** All node ids -> limit (single source; the store imports this, killing its inline map). */
/** @internal Exported for the tests that enumerate it. */
export const TALENT_LIMITS: Readonly<Record<string, number>> = Object.fromEntries(
  ASPECT_TREES.flatMap((t) => t.nodes).map((n) => [n.id, n.limit])
);

// No prototype: a saved talent map is untrusted input, and an id such as `constructor` or `toString` would otherwise
// find a function here and fold its undefined limit into NaN talent points.
const NODE_BY_ID: Readonly<Record<string, TalentNode | undefined>> = Object.freeze(Object.assign(Object.create(null),
  Object.fromEntries(ASPECT_TREES.flatMap((t) => t.nodes).map((n) => [n.id, n]))));

/** The node with this id, or null. */
export function talentNode(id: string): TalentNode | null {
  return NODE_BY_ID[id] || null;
}

/**
 * Load-time refund: every rank the trees no longer allow comes back as a point. The kept build is rebuilt rank by rank
 * through canUnlockTalent, the predicate the store spends through, so a loaded save keeps exactly what a player could
 * take now and a rule added there reaches loads too. Ids go in sorted order, and the passes repeat until nothing is
 * added: a branch waits for its root, a branch whose root is gone comes back with it, and of two rival capstones exactly
 * one keeps its rank: the first the replay reaches with its prerequisite in place, which is not always the first by id
 * (Wildheart keeps Untamed over Apex). The same save always keeps the same capstone.
 */
export function refundUnknownTalents(unlockedTalents: Readonly<Record<string, unknown>> | null | undefined, talentPoints: unknown): { unlockedTalents: Ranks; talentPoints: number } {
  const held: Record<string, number> = {};
  let heldRanks = 0;
  for (const id in (unlockedTalents || {})) {
    const rank = Math.max(0, Math.floor(Number(unlockedTalents?.[id]) || 0));
    heldRanks += rank;
    if (NODE_BY_ID[id] && rank > 0) held[id] = rank;
  }
  const ids = (Object.keys(held) as TalentId[]).sort();
  const kept: Ranks = {};
  let keptRanks = 0;
  for (let added = true; added;) {
    added = false;
    for (const id of ids) {
      while ((kept[id] || 0) < held[id] && canUnlockTalent(id, kept, Infinity)) {
        kept[id] = (kept[id] || 0) + 1;
        keptRanks++;
        added = true;
      }
    }
  }
  return { unlockedTalents: kept, talentPoints: (Number(talentPoints) || 0) + heldRanks - keptRanks };
}

/**
 * EXCLUSIVITY: a capstone names its rival in `excludes`, and holding a rank of the rival closes it. One field, read here
 * and at the unlock site, so the panel and the store cannot disagree.
 */
export function talentBlockedBy(nodeId: TalentId, unlockedTalents: Ranks | null | undefined): TalentId | null {
  const node = NODE_BY_ID[nodeId];
  if (!node || !node.excludes) return null;
  const rival = node.excludes;
  return (unlockedTalents && (unlockedTalents[rival] || 0) > 0) ? rival : null;
}

/** Can this node take another rank right now? Prereq + limit + exclusivity, in one place. */
export function canUnlockTalent(nodeId: TalentId, unlockedTalents: Ranks | null | undefined, talentPoints: number | undefined): boolean {
  const node = NODE_BY_ID[nodeId];
  if (!node) return false;
  if ((talentPoints || 0) <= 0) return false;
  if (((unlockedTalents || {})[nodeId] || 0) >= node.limit) return false;
  if (node.prereq && ((unlockedTalents || {})[node.prereq] || 0) <= 0) return false;
  if (talentBlockedBy(nodeId, unlockedTalents)) return false;
  return true;
}

/** RESPEC: every spent rank back as a point, so a build can be tried again. Returns a new pair, never mutates. */
export function respecTalents(unlockedTalents: Ranks | null | undefined, talentPoints: number | undefined): { unlockedTalents: Ranks; talentPoints: number } {
  let refunded = 0;
  for (const id in (unlockedTalents || {})) refunded += unlockedTalents?.[id as TalentId] || 0;
  return { unlockedTalents: {}, talentPoints: (talentPoints || 0) + refunded };
}
