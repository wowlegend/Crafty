// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { SAVE_VERSION, RETIRED_QUEST_IDS, buildSaveData, splitTombstone, migrateRetired, attributePointsHeld } from '../../src/game/saveSchema.js';
import { xpForLevel } from '../../src/game/progression.js';
import { tIn } from '../../src/i18n/i18n.js';
import { toNotification, notificationText } from '../../src/ui/notifications.js';

// A notice as the toast stack shows it in English: a dictionary key with its vars, or plain text as written.
const noteText = (msg, o) => notificationText(toNotification(msg, 'info', o), (k, v) => tIn('en', k, v));
import { MISSION_CHESTS } from '../../src/missions/sites.js';

/** What a world begun on this build records: it is owed no repair, and no mission was laid over it. */
const NEW_WORLD = ['talents.cut', 'boss.resumeWipe', ...MISSION_CHESTS];

// WHAT AN OLD SAVE CANNOT SHOW ABOUT THE CUT. The saves of tests/saves prove that a world from before it opens whole, is
// paid once and plays; these are the cases no save on file holds: a save from a build newer than this one, a rollback
// between two builds, each retired quest's pay, and what the player is told. They start from
// tests/fixtures/pre-cut-save.json, a world written at c03186fe by the store's own actions and never regenerated.

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(readFileSync(resolve(HERE, '../fixtures/pre-cut-save.json'), 'utf8'));
const fixture = () => structuredClone(FIXTURE);
const POS = { position: { x: 0, y: 18, z: 0 } };
// What a save on disk reads back as: JSON drops undefined and turns Maps into entry arrays.
const onDisk = () => JSON.parse(JSON.stringify(buildSaveData(useGameStore.getState(), POS)));

beforeEach(() => {
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({ isCaptureMode: false, _sessionWorldId: null });
});

it('a save from before the powers keeps a place for every creature it had bound', () => {
  useGameStore.setState({ level: 12, unlockedTalents: { soulbind_snare: 1, soulbind_pack: 1, soulbind_wide: 1, soulbind_bulwark: 1, wildheart_roar: 1 } });
  const old = onDisk();
  delete old.progression.runeBook;
  let saved = old;
  for (let i = 0; i < 2; i++) { // and again from the save it then writes
    useGameStore.setState(useGameStore.getInitialState(), true);
    useGameStore.getState().loadWorldData(saved);
    saved = onDisk();
    expect(useGameStore.getState().getVerbMods().squadCap).toBe(4);
    expect(useGameStore.getState().unlockedTalents.wildheart_roar).toBeUndefined();
  }
});

describe('the tombstone pass-through', () => {
  const planted = () => {
    const f = fixture();
    f.progression.futureField = { nested: [1, 2], word: 'kept' };
    f.game_state.futureFlag = 'kept';
    return f;
  };

  it('keeps carrying the keys across a second load and save (the bag is re-read, not spent)', () => {
    useGameStore.getState().loadWorldData(planted());
    const once = onDisk();
    useGameStore.setState(useGameStore.getInitialState(), true);
    useGameStore.getState().loadWorldData(once);
    expect(onDisk().progression.futureField).toEqual({ nested: [1, 2], word: 'kept' });
  });

  it('holds for one SAVE_VERSION: a save stamped older, or with no version, carries no unknown key forward', () => {
    for (const version of [SAVE_VERSION - 1, undefined]) {
      useGameStore.setState(useGameStore.getInitialState(), true);
      const f = { ...planted(), version };
      useGameStore.getState().loadWorldData(f);
      const saved = onDisk();
      expect(saved.progression.level, `SETUP: the version-${version} save did not load`).toBe(5);
      expect('futureField' in saved.progression, `a version-${version} save carried its unknown key forward`).toBe(false);
      expect('futureFlag' in saved.game_state, `a version-${version} save carried its unknown key forward`).toBe(false);
    }
  });

  it('a save from a NEWER build (a rollback) still carries its unknown keys', () => {
    useGameStore.getState().loadWorldData({ ...planted(), version: SAVE_VERSION + 1 });
    expect(onDisk().progression.futureField).toEqual({ nested: [1, 2], word: 'kept' });
  });

  it('never holds a key this build writes, and a held value never shadows a live one', () => {
    const bag = splitTombstone(planted());
    // attributes and spellLevels (W1-H item 6) and the four Aspect banks (item 5) are keys this build stopped writing, so
    // they are held like the planted one.
    expect(Object.keys(bag.progression), 'the bag took keys this build writes').toEqual(['attributes', 'spellLevels', 'ferocityBanked', 'kineticBanked', 'soulBanked', 'resonanceBanked', 'futureField']);
    // gameMode is a key this build stopped writing at the Cut (W1-H item 4), so it is held like the planted one.
    expect(Object.keys(bag.game_state), 'the bag took keys this build writes').toEqual(['gameMode', 'futureFlag']);
    const built = buildSaveData({ level: 7, isDay: false, _tombstone: { progression: { level: 99 }, game_state: { isDay: true } } }, POS);
    expect(built.progression.level, 'a tombstoned value overwrote the live level').toBe(7);
    expect(built.game_state.isDay, 'a tombstoned value overwrote the live isDay').toBe(false);
  });

  it('a new world does not inherit the last world\'s tombstone', () => {
    useGameStore.getState().loadWorldData(planted());
    expect(onDisk().progression.futureField, 'SETUP: the planted key never reached the save').toBeTruthy();
    useGameStore.getState().startNewWorld('local_fresh');
    const saved = onDisk();
    expect('futureField' in saved.progression, 'a new world wrote the old world\'s unknown key').toBe(false);
    expect('futureFlag' in saved.game_state, 'a new world wrote the old world\'s unknown key').toBe(false);
  });
});

describe('retired quests in progress', () => {
  const ids = (quests) => (quests || []).map((q) => q && q.id);

  it('are held out of play and written back as they were, for the version before to find', () => {
    const f = fixture();
    f.questState.quests.push({ id: 'architect', type: 'block_place', target: 100, progress: 37 }, { id: 'world_builder', type: 'block_place', target: 500, progress: 120 });
    const retired = f.questState.quests.filter((q) => RETIRED_QUEST_IDS.has(q.id));
    expect(ids(retired), 'SETUP: the fixture changed').toEqual(['first_blood', 'builder', 'architect', 'world_builder']);
    useGameStore.getState().loadWorldData(f);
    expect(ids(useGameStore.getState().questState.quests)).toEqual(['hunter']);
    expect(onDisk().questState.quests.slice(1)).toEqual(retired);
  });

  it('a save older than SAVE_VERSION loses them', () => {
    useGameStore.getState().loadWorldData({ ...fixture(), version: SAVE_VERSION - 1 });
    expect(ids(useGameStore.getState().questState.quests)).toEqual(['hunter']);
    expect(ids(onDisk().questState.quests)).toEqual(['hunter']);
  });
});

// A RETIRED QUEST THE SAVE COMPLETED AND NEVER CLAIMED is paid on load, as the claim the player can no longer make
// would have paid it, and becomes claimed. Builder's authored reward was 50 XP, 24 wood and 20 coins (questRewards: 0.4
// of the XP); Architect's 150 XP and 60 coins; World Builder's 400 XP and 160 coins.
describe('a completed, unclaimed retired quest', () => {
  const ids = (quests) => (quests || []).map((q) => q && q.id);
  const done = (f, id, target) => {
    const q = f.questState.quests.find((e) => e.id === id) || f.questState.quests[f.questState.quests.push({ id, type: 'block_place', target }) - 1];
    Object.assign(q, { progress: target, completed: true, claimed: false });
    return f;
  };
  const read = () => {
    const s = useGameStore.getState();
    return { totalXP: s.totalXP, level: s.level, coins: s.coins, wood: s.inventory.blocks.wood, quests: ids(s.questState.quests), claimed: s.questState.completedQuestIds };
  };
  let notes;
  const questNotes = () => notes.filter((n) => n.startsWith('Builder: ') || n.startsWith('Reward: '));
  beforeEach(() => {
    notes = [];
    useGameStore.setState({ addNotification: (msg, _type, o) => notes.push(noteText(msg, o)) });
  });

  it('pays its reward once on load, and the quest comes back claimed, out of the feed and out of the held set', () => {
    const before = { totalXP: FIXTURE.progression.totalXP, coins: FIXTURE.progression.coins, wood: FIXTURE.player_data.inventory.blocks.wood };
    useGameStore.getState().loadWorldData(done(fixture(), 'builder', 20));
    const s = read();
    expect(s.totalXP - before.totalXP, 'the Builder XP was not paid, or paid twice').toBe(50);
    expect(s.coins - before.coins, 'the Builder coins were not paid, or paid twice').toBe(20);
    expect(s.wood - before.wood, 'the Builder wood was not paid, or paid twice').toBe(24);
    expect(s.quests, 'the paid quest reached the live feed').toEqual(['hunter']);
    expect(s.claimed, 'the paid quest is not recorded as claimed').toEqual(['builder']);
    expect(questNotes(), 'the player was not told what the load paid').toEqual(['Builder: +50 XP, +20 coins, +24 Oak Wood']);
    const saved = onDisk();
    expect(ids(saved.questState.quests), 'the paid quest is still held for a rollback to claim again').toEqual(['hunter', 'first_blood']);
    expect(saved.questState.completedQuestIds, 'the save lost the claim').toEqual(['builder']);
    // talents.cut is the talent refund every pre-cut save is owed.
    expect(saved.migrated, 'the save does not record the migration').toEqual(['quests.builder', 'talents.cut', 'boss.resumeWipe']);
  });

  it('pays every retired quest, at each one\'s authored reward', () => {
    const f = done(done(done(fixture(), 'builder', 20), 'architect', 100), 'world_builder', 500);
    const xp0 = f.progression.totalXP;
    const coins0 = f.progression.coins;
    useGameStore.getState().loadWorldData(f);
    expect(useGameStore.getState().totalXP - xp0, 'the three retired rewards were not paid in full').toBe(50 + 150 + 400);
    expect(useGameStore.getState().coins - coins0).toBe(20 + 60 + 160);
    expect(onDisk().migrated).toEqual(['quests.builder', 'quests.architect', 'quests.world_builder', 'talents.cut', 'boss.resumeWipe']);
  });

  it('pays nothing for one in progress or already claimed, and records nothing for it', () => {
    const f = fixture();
    f.questState.quests.push({ id: 'architect', type: 'block_place', target: 100, progress: 100, completed: true, claimed: true });
    useGameStore.getState().loadWorldData(f);
    expect(useGameStore.getState().totalXP, 'an incomplete or claimed retired quest was paid').toBe(FIXTURE.progression.totalXP);
    expect(useGameStore.getState().coins).toBe(FIXTURE.progression.coins);
    expect(questNotes(), 'a load that paid nothing announced a payment').toEqual([]);
    expect(onDisk().migrated, 'a migration that ran nothing was recorded').toEqual(['talents.cut', 'boss.resumeWipe']);
  });

  it('a save older than SAVE_VERSION is still paid, and its record is still read', () => {
    const old = { ...done(fixture(), 'builder', 20), version: SAVE_VERSION - 1 };
    useGameStore.getState().loadWorldData(structuredClone(old));
    expect(useGameStore.getState().totalXP - FIXTURE.progression.totalXP, 'a pre-bump save lost what it was owed').toBe(50);
    useGameStore.setState(useGameStore.getInitialState(), true);
    useGameStore.getState().loadWorldData({ ...structuredClone(old), migrated: ['quests.builder'] });
    expect(useGameStore.getState().totalXP, 'a pre-bump save that records the payment was paid again').toBe(FIXTURE.progression.totalXP);
  });
});

// THE RECORD, for a migration whose source the tombstone keeps writing back (the shape the later Cut steps take: a held
// key summed into a live one). Without the record each load would pay again.
describe('the migration record', () => {
  const oldBank = [{ name: 'progression.oldBank', run: (s) => (s.progression?.oldBank ? { reward: { xp: 0, coins: s.progression.oldBank, item: null } } : null) }];

  it('runs a migration once though its source key is still held and written back', () => {
    const save = fixture();
    save.progression.oldBank = 7;
    const first = migrateRetired(save, oldBank);
    expect(first.coins, 'SETUP: the migration did not run on the first load').toBe(7);
    expect(first.migrated).toEqual(['progression.oldBank']);
    const next = JSON.parse(JSON.stringify(buildSaveData({ _tombstone: { ...splitTombstone(save), migrated: first.migrated } }, POS)));
    expect(next.progression.oldBank, 'SETUP: the tombstone stopped holding the source key').toBe(7);
    expect(next.migrated, 'the save did not write the record').toEqual(['progression.oldBank']);
    expect(migrateRetired(next, oldBank).coins, 'the migration ran again on the next load').toBe(0);
  });

  it('a load keeps the names it does not run, and a new world starts with none', () => {
    useGameStore.getState().loadWorldData({ ...fixture(), migrated: ['progression.oldBank', 7, 'progression.oldBank'] });
    expect(onDisk().migrated, 'a load dropped a recorded name, or kept a junk one').toEqual(['progression.oldBank', 'talents.cut', 'boss.resumeWipe']);
    useGameStore.getState().startNewWorld('local_fresh');
    expect(onDisk().migrated, 'a new world inherited the last world\'s record').toEqual(NEW_WORLD);
  });
});

describe('the attribute points a save holds', () => {
  it('counts allocated and unspent points alike, and a broken field adds nothing', () => {
    expect(attributePointsHeld({ strength: 10, agility: 10, intellect: 10, armor: 0, attributePoints: 0 })).toBe(0);
    expect(attributePointsHeld({ strength: 15, agility: 10, intellect: 10, armor: 0, attributePoints: 0 })).toBe(5);
    expect(attributePointsHeld({ strength: 10, agility: 10, intellect: 10, armor: 3, attributePoints: 2 })).toBe(5);
    expect(attributePointsHeld({ strength: NaN, agility: -4, intellect: '12', armor: null, attributePoints: Infinity })).toBe(0);
    expect(attributePointsHeld(null)).toBe(0);
  });
});

// THE CUT'S RECORD, THE HELD GRAB AND THE NOTICE. A pre-Cut build writes `attributes` into every save it touches, so a
// rollback makes a post-Cut save look pre-Cut to the next load here; only the record (talents.cut, written on every save
// this build makes or loads) tells the two apart.
describe('the Cut is recorded on every save, a load ends a held grab, and the notice counts what is spendable', () => {
  const PRE_CUT_DEFAULTS = { strength: 10, agility: 10, intellect: 10, armor: 0 };
  const postCut = () => {
    useGameStore.setState({ level: 6, talentPoints: 1, unlockedTalents: { wildheart_roar: 1, wildheart_endurance: 2 } });
    const blob = onDisk();
    delete blob.progression.runeBook; // written before the powers
    useGameStore.setState(useGameStore.getInitialState(), true);
    return blob;
  };
  // What a pre-Cut build writes back when it loads and saves a world: its own attributes record, the rest as it was.
  const rolledBack = (blob, attributePoints) => {
    const back = structuredClone(blob);
    back.progression.attributes = { ...PRE_CUT_DEFAULTS, attributePoints };
    return back;
  };
  let notes;
  const cutNotes = () => notes.filter((n) => n.startsWith('Magic is new'));
  beforeEach(() => {
    notes = [];
    useGameStore.setState({ addNotification: (msg, _type, o) => notes.push(noteText(msg, o)) });
  });

  it('a session that has loaded nothing writes the record, and so does a new world', () => {
    expect(onDisk().migrated, 'a save from a session that loaded nothing lacks the record').toEqual(NEW_WORLD);
    useGameStore.getState().startNewWorld('local_fresh');
    expect(onDisk().migrated).toEqual(NEW_WORLD);
  });

  it('a post-Cut save loaded here is recorded, so a rollback writing attributes into it cannot respec it', () => {
    const unrecorded = { ...postCut(), migrated: [] }; // a post-Cut save written before the record was kept on every save
    expect(migrateRetired(unrecorded).migrated, 'a post-Cut save loaded here was not recorded').toEqual(['talents.cut', 'boss.resumeWipe']);
    useGameStore.getState().loadWorldData(unrecorded);
    const reloaded = onDisk();
    expect(reloaded.migrated).toEqual(['talents.cut', 'boss.resumeWipe']);
    for (const blob of [postCut(), reloaded]) {
      useGameStore.setState(useGameStore.getInitialState(), true);
      useGameStore.setState({ addNotification: (msg, _type, o) => notes.push(noteText(msg, o)) });
      useGameStore.getState().loadWorldData(rolledBack(blob, 10));
      const s = useGameStore.getState();
      expect(s.runeBook.was, 'a post-Cut save was paid the refund after a rollback wrote attributes').toEqual({ talents: { wildheart_roar: 1, wildheart_endurance: 2 }, points: 1 });
    }
    // The control: the same rolled-back blob with no record is taken for a pre-Cut save and refunded.
    useGameStore.setState(useGameStore.getInitialState(), true);
    useGameStore.getState().loadWorldData({ ...rolledBack(postCut(), 10), migrated: [] });
    expect(useGameStore.getState().runeBook.was, 'SETUP: an unrecorded save with attributes was not refunded').toEqual({ talents: {}, points: 1 + 3 + 2 });
  });

  it('every load ends a held grab: the refund\'s respec, and any other world', () => {
    for (const blob of [fixture(), postCut()]) {
      useGameStore.setState({ voidhandHeld: true, heldPhantom: { color: '#8A8E94' } });
      useGameStore.getState().loadWorldData(blob);
      const s = useGameStore.getState();
      expect(s.voidhandHeld, 'a grabbed block was carried through a load').toBe(false);
      expect(s.heldPhantom).toBe(null);
    }
  });

  it('the notice counts the runes to choose after the load paid a retired quest\'s XP, and is said once', () => {
    const f = fixture();
    const q = f.questState.quests.find((e) => e.id === 'builder');
    Object.assign(q, { progress: q.target, completed: true, claimed: false });
    f.progression.currentXP = xpForLevel(f.progression.level) - 10; // the Builder's 50 XP crosses a level
    useGameStore.getState().loadWorldData(f);
    const s = useGameStore.getState();
    expect(s.level, 'SETUP: the Builder XP did not level the player').toBe(6);
    expect(s.runeBook.owed, 'eight points, and the level the Builder brought').toHaveLength(8 + 1);
    expect(cutNotes()).toEqual(['Magic is new! 9 runes are yours to choose: press K']);
    notes.length = 0;
    const again = onDisk();
    useGameStore.getState().loadWorldData(again);
    expect(useGameStore.getState().runeBook.owed).toHaveLength(9);
    expect(cutNotes(), 'a save of this build was told its magic is new').toEqual([]);
  });

  it('a save with nothing to choose raises no notice', () => {
    const none = fixture();
    Object.assign(none.progression, { level: 1, currentXP: 0, talentPoints: 0, unlockedTalents: {}, attributes: { ...PRE_CUT_DEFAULTS, attributePoints: 4 } });
    useGameStore.getState().loadWorldData(none);
    expect(useGameStore.getState().runeBook.owed).toEqual([]);
    expect(cutNotes()).toEqual([]);
  });
});
