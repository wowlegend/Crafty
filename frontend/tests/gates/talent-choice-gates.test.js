import { describe, it, expect, beforeEach } from 'vitest';
import {
  ASPECT_TREES, TALENT_LIMITS,
  canUnlockTalent, talentBlockedBy, respecTalents,
} from '../../src/game/talentTree.js';
import { VERB_BASE, foldVerbMods } from '../../src/game/verbMods.js';
import { useGameStore } from '../../src/store/useGameStore';

const NODES = ASPECT_TREES.flatMap((t) => t.nodes);

/**
 * C4/Q24 — the tree is a CHOICE now, and the store is the authority on what may be taken.
 *
 * The stated problem in one sentence: *with 18 nodes that all add a number, there is no build to
 * choose, so there is no build to come back and try differently.* Fifteen of eighteen added a flat stat,
 * there were no capstones, no mutually exclusive picks and no respec, and the tree drained by L18.
 *
 * TWO MECHANISMS, both one field or one function: `excludes` on a node, and a respec that refunds. The
 * capstones are ADDITIVE — new nodes behind existing prereqs — because making two existing nodes
 * exclusive would silently remove power from every saved character, which is a balance change wearing
 * a mechanism's clothes.
 *
 * AND A HOLE FOUND WHILE WIRING IT. `spendTalentPoint` checked points and limit and NEVER `prereq`, so
 * the tree's own shape was advisory — held up by whatever the panel chose to grey out, with the store,
 * which is the authority, happily ranking a gated node. `tests/store/progressionXp.test.js` had a case
 * that spent nine points into `voidhand_crush` with its prereq untaken and expected 2 ranks: it passed
 * BECAUSE the bug existed. Both are fixed here and there.
 *
 * BLIND SPOT, stated (R7): nothing here renders the talent panel or clicks anything. Whether the UI
 * greys out an excluded node, or offers the respec at all, is unchecked — the store refusing the spend
 * is the invariant, and a panel that lets you click a dead button is a separate (milder) defect.
 *
 * Every node changes a verb rather than adding a stat (DECISIONS 2026-10-28 W1-H item 6), so a capstone is checked
 * through game/verbMods.js and a respec moves no health or mana cap.
 */
describe('C4 the talent tree is a choice', () => {
  beforeEach(() => {
    useGameStore.setState({ unlockedTalents: {}, talentPoints: 20, level: 10 });
  });

  it('every node id is unique and every limit is a positive integer', () => {
    // R3a: the sweeps below quantify over NODES. An empty or duplicated table makes them vacuous.
    expect(NODES.length).toBeGreaterThanOrEqual(18);
    expect(new Set(NODES.map((n) => n.id)).size).toBe(NODES.length);
    for (const n of NODES) expect(Number.isInteger(n.limit) && n.limit > 0, `${n.id} has a bad limit`).toBe(true);
    expect(Object.keys(TALENT_LIMITS).length).toBe(NODES.length);
  });

  it('EXCLUSIVITY IS SYMMETRIC — a one-way exclude is a node you can sneak past by ordering', () => {
    // The failure this prevents: A excludes B but B does not exclude A, so taking B first then A gets
    // you both. Swept over the whole table rather than checked on the pair I happened to write.
    let pairs = 0;
    for (const n of NODES) {
      if (!n.excludes) continue;
      const rival = NODES.find((m) => m.id === n.excludes);
      expect(rival, `${n.id} excludes '${n.excludes}', which is not a node`).toBeTruthy();
      expect(rival.excludes, `${rival.id} does not exclude ${n.id} back — take them in the other order and you get both`)
        .toBe(n.id);
      pairs++;
    }
    expect(pairs, 'no exclusive nodes exist — the tree has no choice in it').toBeGreaterThanOrEqual(8);
  });

  it('an exclusive rival becomes UNTAKEABLE once its pair is ranked, in the store', () => {
    // Driven through the real action, not the pure predicate: the predicate is worth nothing if
    // spendTalentPoint does not consult it.
    const s = () => useGameStore.getState();
    s().spendTalentPoint('voidhand_grasp');
    s().spendTalentPoint('voidhand_twin');
    s().spendTalentPoint('voidhand_singularity');
    expect(s().unlockedTalents.voidhand_singularity, 'the capstone could not be taken at all').toBe(1);
    const pointsBefore = s().talentPoints;
    s().spendTalentPoint('voidhand_horizon');
    expect(s().unlockedTalents.voidhand_horizon, 'both halves of an either/or were taken').toBeUndefined();
    expect(s().talentPoints, 'a refused spend still consumed a point').toBe(pointsBefore);
  });

  it('the STORE refuses a node whose prereq is untaken — it used to allow it', () => {
    const s = () => useGameStore.getState();
    s().spendTalentPoint('voidhand_twin');
    expect(s().unlockedTalents.voidhand_twin, 'a gated node was ranked with no prereq').toBeUndefined();
    expect(s().talentPoints).toBe(20);
  });

  it('RESPEC refunds every rank and moves no health or mana cap (no talent adds a stat)', () => {
    const s = () => useGameStore.getState();
    s().spendTalentPoint('voidhand_grasp');
    s().spendTalentPoint('voidhand_twin');
    const spent = 20 - s().talentPoints;
    expect(spent).toBe(2);
    const maxBefore = s().maxHealth;
    s().respecTalentPoints();
    expect(s().unlockedTalents, 'respec left ranks behind').toEqual({});
    expect(s().talentPoints, 'respec did not refund every point').toBe(20);
    expect(s().maxHealth, 'a respec moved the health cap').toBe(maxBefore);
    expect(s().playerHealth, 'a respec healed the player past the cap').toBeLessThanOrEqual(s().maxHealth);
  });

  it('capstones CHANGE A VERB through the verbMods fold — no dead config', () => {
    // A capstone with no modifier would need a call site, and a table entry nothing reads is dead config
    // that looks like a feature. Every exclusive node must move one verb number when taken.
    let checked = 0;
    for (const n of NODES.filter((x) => x.excludes)) {
      expect(n.mod, `${n.id} is exclusive but changes no verb — it would do nothing when taken`).toBeTruthy();
      const folded = foldVerbMods({ [n.id]: 1 }, null);
      expect(folded[n.mod.key], `${n.id} folds to nothing`).toBeCloseTo(VERB_BASE[n.mod.key] + n.mod.add, 10);
      checked++;
    }
    expect(checked).toBe(8);
  });

  it('the pure predicate and the store agree — one authority, not two', () => {
    expect(canUnlockTalent('voidhand_twin', {}, 5), 'prereq untaken must be refused').toBe(false);
    expect(canUnlockTalent('voidhand_grasp', {}, 0), 'no points must be refused').toBe(false);
    expect(canUnlockTalent('voidhand_grasp', {}, 5)).toBe(true);
    expect(talentBlockedBy('voidhand_horizon', { voidhand_singularity: 1 })).toBe('voidhand_singularity');
    expect(talentBlockedBy('voidhand_grasp', { voidhand_singularity: 1 })).toBe(null);
    expect(respecTalents({ a: 2, b: 1 }, 3)).toEqual({ unlockedTalents: {}, talentPoints: 6 });
  });

});

