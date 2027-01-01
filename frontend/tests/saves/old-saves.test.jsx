// @vitest-environment jsdom
import { settled } from '../../src/game/road.ts';
import { asTalents, placesAt, placesOf } from '../../src/game/soulbind.ts';
import { seenAtFirst } from '../../src/game/seenLand.ts';
import { liveSiege } from '../../src/game/cutSiege.ts';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { render } from '@testing-library/react';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * EVERY SAVE THE GAME EVER WROTE STILL OPENS AND PLAYS. Each JSON beside this file was written by the game's own code of
 * its day (README.md says which, and how to add one). It comes back as it was written, except as CHANGED says; a new file
 * needs no line here.
 */
const h = vi.hoisted(() => ({ frame: null, camera: null, body: null, world: null, wall: 10 }));
vi.mock('@react-three/fiber', async (orig) => ({
  ...(await orig()),
  useFrame: (cb) => { h.frame = cb; },
  useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
}));
vi.mock('@react-three/rapier', async () => {
  const R = await import('react');
  return {
    RigidBody: R.forwardRef(function RigidBody(_props, ref) { R.useImperativeHandle(ref, () => h.body); return null; }),
    CapsuleCollider: () => null, CuboidCollider: () => null, CylinderCollider: () => null,
    useRapier: () => ({ rapier: RAPIER, world: h.world }),
  };
});
vi.mock('../../src/render/playerRender', () => ({ StableMagicHands: () => null }));
vi.mock('../../src/render/ViewmodelLayer.jsx', () => ({ ViewmodelLayer: ({ children }) => <>{children}</> }));
vi.mock('../../src/render/BeastAvatar', () => ({ BeastAvatar: () => null }));
vi.mock('../../src/world/SquadAISystem.jsx', () => ({ SquadAISystem: () => null }));
vi.mock('../../src/world/ElementZoneSystem.jsx', () => ({ ElementZoneSystem: () => null }));

const { S, onDisk, boot, leave, play } = await import('./_page.jsx');
const { sitesHere, takenByMission, wardHere } = await import('../../src/missions/ward.ts');
const { missionRuns } = await import('../../src/missions/live.ts');
const { toWorld } = await import('../../src/missions/sites.ts');
const { BEAM } = await import('../../src/missions/rift/site.ts');
const { Inventory } = await import('../../src/ui/panels/panelBundle.js');
const { PERSISTED_KEYS, SAVE_VERSION, buildSaveData } = await import('../../src/game/saveSchema.js');
const { BLOCK_ID } = await import('../../src/world/blockIds.js');
const { deriveMaxStats } = await import('../../src/game/progression.js');
const { litLights } = await import('../../src/game/lights.js');
const { fromOld, newBook } = await import('../../src/powers/book.ts');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { savedSeed } = await import('../../src/world/worldMint.ts');

const SAVES = Object.entries(import.meta.glob('./*.json', { eager: true, import: 'default' })).map(([path, save]) => [path.slice(2, -5), save]);

/** Things that left the game: no bag and no chest shows one. */
const GONE = ['crystals', 'wand', 'pickaxe', 'Raw Porkchop', 'Raw Beef', 'Cooked Porkchop', 'Cooked Beef', 'Rotten Flesh', 'Damage Scroll', 'Shield Scroll', 'water'];
/** Quests that left it: one done and never claimed is paid as the save opens. */
const GONE_QUESTS = ['builder', 'architect', 'world_builder', 'first_blood', 'miner'];

/** The game as it would be saved this moment: every field a save has, the ones a later version adds among them. */
const asSaved = (state = S()) => {
  const { world_data, chests, player_data: { inventory, health, mana }, questState, progression, game_state } = JSON.parse(JSON.stringify(buildSaveData(state)));
  return { blocks: world_data.blocks, chests, bag: inventory, health, mana, quests: questState, progression, game: game_state };
};

/** What `save` should come back as: all it says, and a new player's part of whatever its version did not know. */
function asItWas(save) {
  const fresh = asSaved(useGameStore.getInitialState());
  // The current format carries what this version no longer reads, for the version before to find; an older one leaves it.
  const over = (now, was = {}) => ({ ...now, ...Object.fromEntries(Object.entries(was).filter(([k]) => k in now || save.version === SAVE_VERSION)) });
  const { blocks, tools, magic } = save.player_data.inventory, progression = over(fresh.progression, save.progression);
  progression.fieldGuide = { ...progression.fieldGuide, starlit: progression.fieldGuide.starlit ?? [] }; // since 31 December
  // How deep a night may go begins, for a save from before one could choose, at half the nights it had lived through (game/dark.ts).
  // What they have seen of the land begins, for a save from before the map, at every shrine they had walked to.
  const seen = seenAtFirst([...(save.game_state?.shrines?.reached ?? []), ...(save.game_state?.shrines?.lit ?? [])]);
  const game = { ...over(fresh.game, save.game_state), landSeen: (save.game_state?.landSeen ?? seen) || undefined, dark: save.game_state?.dark ?? { step: 0, open: Math.min(10, Math.max(0, Math.floor(((save.progression?.nightCount ?? save.game_state?.nightCount ?? 0) - 1) / 2))), held: [] }, ...savedSeed(save.game_state, save.world_data.blocks, save.player_data.position) };
  return {
    blocks: save.world_data.blocks, chests: save.chests ?? [], bag: { blocks, tools, magic }, health: save.player_data.health, mana: save.player_data.mana,
    // The chest a new world begins with was opened long ago in any that was played before a save said so.
    quests: save.questState ?? null, progression, game: { ...game, firstChestOpened: save.game_state?.firstChestOpened ?? true, bossState: { ...game.bossState, active: false } }, // however they left the fight, the dragon waits at its lair
  };
}

/** The bag of a save from June, which named a thing with its picture in front and left for good what the game no longer has. */
const june = (bag) => Object.fromEntries(Object.entries(bag).map(([part, things]) => {
  const out = {};
  for (const [key, n] of Object.entries(things)) {
    const thing = key.replace(/^[^\p{L}]+/u, '');
    if (!GONE.includes(thing)) out[thing] = (out[thing] ?? 0) + n;
  }
  return [part, out];
}));
/**
 * The Cut: a level had paid five attribute points and a talent point, and four bars held what the ember bar holds now. The
 * five talents and the point unspent come back as points, with one more for each five attribute points, and the bars are
 * summed. Builder left with it: done and not claimed, it is paid.
 */
const theCut = ({ bag, quests, progression, ...rest }) => ({
  ...rest,
  bag: { ...bag, blocks: { ...bag.blocks, wood: bag.blocks.wood + 24 } },
  quests: { ...quests, quests: quests.quests.filter((q) => q.id !== 'builder'), completedQuestIds: [...quests.completedQuestIds, 'builder'] },
  progression: {
    ...progression, unlockedTalents: {}, talentPoints: 6 + 6, ember: 100,
    currentXP: progression.currentXP + 50, totalXP: progression.totalXP + 50, coins: progression.coins + 20,
  },
});
/** Miner made way for the caves' own quest: done and not claimed, it is paid. One still going is kept out of the way, after the rest. */
const thirtyBlocks = ({ bag, quests, progression, ...rest }) => {
  const miner = quests.quests.find((q) => q.id === 'miner'), others = quests.quests.filter((q) => q !== miner);
  if (!miner.completed) return { ...rest, bag, progression, quests: { ...quests, quests: [...others, miner] } };
  return {
    ...rest,
    bag: { ...bag, blocks: { ...bag.blocks, 'Iron Helmet': 1 } },
    quests: { ...quests, quests: others, completedQuestIds: [...quests.completedQuestIds, 'miner'] },
    progression: { ...progression, currentXP: progression.currentXP + 60, totalXP: progression.totalXP + 60, coins: progression.coins + 24 },
  };
};
/** The dragon's fall was the win once. The treasure is now, and a world won before it has that still to come. */
const dragonOf = (was, bossState = was.game.bossState) => ({ ...was, game: { ...was.game, bossState, gameWon: false } });
/** The powers: what it had learned and the points it had to spend are runes, most of them to choose; the binding keeps its places, or gets its level's, and the beast is everyone's. */
const thePowers = ({ progression, ...rest }) => ({
  ...rest,
  progression: {
    ...progression, talentPoints: 0, runeBook: fromOld(progression.level, progression.unlockedTalents, progression.talentPoints),
    unlockedTalents: asTalents(Math.max(placesOf(progression.unlockedTalents), placesAt(progression.level))), // its places for bound creatures
  },
});
/** What a save comes back as, where that is not what it says. */
const CHANGED = {
  '2026-06-02-first-worlds': (was) => ({ ...was, bag: june(was.bag) }),
  // Won before the dragon's own fight was saved: it lies slain, and its return is counted from the night of this load.
  '2026-08-03-dragon-slain': (was) => dragonOf(thirtyBlocks(theCut(was)), { health: 0, active: false, defeated: true, tier: 1, killNight: 3 }),
  '2026-10-28-before-the-cut': (was) => thirtyBlocks(theCut(was)),
  // A fault of that week woke the dragon this player had slain; it lies slain again.
  '2026-10-31-dragon-wiped': (was) => dragonOf(was, { health: 0, active: false, defeated: true, tier: 1, killNight: 4 }),
  '2026-12-23-pup-and-glider': (was) => dragonOf(thirtyBlocks(was)),
  // Their level has a place for a bound creature, whoever wrote that they have none.
  '2026-12-24-before-the-kept-flame': (was) => ({ ...was, progression: { ...was.progression, unlockedTalents: asTalents(placesAt(was.progression.level)) } }),
};

/** More of the game played: every part of a save moved on, so one the game stopped writing cannot come back as it was. */
const DAYS_LATER = {
  level: 9, currentXP: 12, totalXP: 4321, binds: 4, coins: 77, nightCount: 7, lastRewardedNight: 6,
  equipment: { head: 'Iron Helmet', chest: null, boots: null, weapon: 'Giant Reaver', offhand: null, relic: 'Lodestone', relic2: 'Blood Cup' }, relicTiers: { Lodestone: 3 },
  crates: { opened: 20, gift: false, rare: 2, legendary: 3, mythic: 15, owed: ['mythic'] }, sureCrates: [{ least: 'rare', plus: 12 }, { plus: 1 }], weaponTemper: { 'Giant Reaver': 2 }, ember: 41, emberBuildDay: { night: 7, built: 3 },
  trophies: { 'Duskpelt Hood': [1, 5, 4] }, squad: [{ type: 'slagrunner', wins: 2, name: 'Button' }], home: [{ type: 'duskhound' }, { type: 'rimelet', wins: 3, starlit: true }], fieldGuide: { seen: ['scorchnewt', 'slagrunner', 'rimelet'], bound: ['slagrunner', 'rimelet'], starlit: ['rimelet'] },
  selectedBlock: 'stone', activeSpell: 'iceball', gameTime: 7900, isDay: false, siege: liveSiege({ night: 7, wave: 2, felled: [0, 3] }, { isDay: false, nightCount: 7, worldSeed: 1 }), hearthLit: false, fireOutOn: 6, hearthFlame: 0.5, gameWon: true,
  reachedShrines: ['2_-6', '9_9'], rewardedShrines: ['9_9'], firstChestOpened: false, litShrines: ['9_9'], questSpine: { index: 5, accepted: true, done: false }, missions: { bell: { tide: 1, seen: true }, giant: { done: true } },
  bossActive: true, bossHealth: 800, bossDefeated: false, bossTier: 1, bossKillNight: 2, dragonCalled: true, playerHealth: 55, mana: 31,
  pup: { name: 'Gale', stage: 2, wins: 14 }, travelGear: { glider: true, flown: true }, fishBook: { perch: { n: 3, best: 31 } }, ship: { x: 140, z: -310, yaw: 1.2 }, ringAt: [29, 55.05, 0], cavesShut: ['home1', '3,-2'], landKept: true, landSeen: seenAtFirst(['9_9']), landMark: { x: 210, z: -96 },
  runeBook: { ...newBook(), open: ['fire', 'void'], owned: { 'steel-blow': 2 }, worn: { blow: 'steel-blow' }, owed: ['any'] },
  cratesOut: 2, bloodTally: { night: 7, felled: 9, coins: 60, crates: 1 }, sevenHeld: 6, skinHeld: 5, roadPaid: { day: 20818, lit: 5, best: 154, far: 8, most: 8, relic: 20818 }, wonders: { known: { riptide: 2, moonfall: 1 }, on: { 'Iron Sword': ['riptide'] } }, flasks: 1, dark: { step: 4, open: 7, held: [3, 6] }, fellTo: { dragon: 2 },
  lords: { coming: { night: 7, type: 'pyrehorn', name: [8, 3], natures: ['veiled', 'stone'], saw: null, beat: 1, how: 'fell' }, marks: [{ name: [1, 5], natures: ['twice'], night: 4, beat: 0 }], tally: { blade: 12 } },
  vigil: { held: 6, best: 8, step: 2, fed: 1, mark: { held: 5, step: 2 }, loads: [{ id: 4, kind: 'horn', x: 3, y: 51.8, z: 1, by: null, n: 1 }], next: 5, out: null, star: 7, beast: 0, dawns: 6 },
  sentNight: '1.39u.1.7.3.14.4.19.0.1.9.2.Iron_Sword',
};
/** What the visit itself moved on, the world it stands in, and the two maxima a load works out again. */
const PLAYED = ['_tombstone', 'worldBlocks', 'chests', 'inventory', 'questState', 'worldSeed', 'maxHealth', 'maxMana'];
/** The blocks by the number a save keeps for each: a number never comes to mean another block. */
const BLOCKS = ['grass', 'dirt', 'stone', 'sand', 'snow', 'wood', 'leaves', 'cactus', 'water', 'coal', 'iron', 'gold', 'diamond', 'cobblestone', 'glass', 'lantern'];

const cellOf = (key) => { const [x, y, z] = key.split('_').map(Number); return { x, y, z }; };

/** Why the body does not stand, or null: rock over its head from inside, a wall in its side, or no ground under it. */
function notStanding({ x, y, z }) {
  const cast = (dy, reach) => h.world.castRayAndGetNormal(new RAPIER.Ray({ x, y, z }, { x: 0, y: dy, z: 0 }), reach, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
  const up = cast(1, 250);
  // A ground's triangles face the air, and Rapier numbers one met from behind past the mesh's own count.
  if (up && up.featureId >= up.collider.indices().length / 3) return 'in the rock';
  const body = new RAPIER.Capsule(0.5, 0.35);
  if (h.world.intersectionWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, body, RAPIER.QueryFilterFlags.ONLY_FIXED)) return 'reaching into a wall';
  return cast(-1, 1.6) ? null : 'over nothing';
}

const inWall = (key) => { const { x, y, z } = cellOf(key); return wardHere(x, y, z) === 'stone'; };
/** A cell of the mission's own stone, the first from its floor up; null for one that stands on the land as it is. */
function wallOf(site) {
  for (let y = site.floor - 2; y < site.floor + 30; y++) {
    for (let x = site.x - 48; x < site.x + 48; x++) {
      for (let z = site.z - 48; z < site.z + 48; z++) if (wardHere(x, y, z) === 'stone') return { x, y, z };
    }
  }
  return null;
}

const numbersIn = (v, path = '') => (typeof v === 'number' ? [[path, v]]
  : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => numbersIn(x, `${path}.${k}`)) : []);

it('a block in a save is still the block it was', () => {
  expect(BLOCKS.map((name) => BLOCK_ID[name])).toEqual(BLOCKS.map((_, i) => i + 1));
});

it('every part of a save is moved on before it is saved again', () => {
  expect(PERSISTED_KEYS.filter((k) => !PLAYED.includes(k) && !(k in DAYS_LATER)), 'give it another value in DAYS_LATER above, so a save that lost it shows').toEqual([]);
});

describe.each(SAVES)('%s', (name, save) => {
  let p, opened, open, landed;
  const problems = vi.spyOn(console, 'error');
  beforeAll(async () => {
    problems.mockClear();
    onDisk(save);
    opened = boot();
    open = { saved: asSaved(), bag: S().inventory.blocks, chests: [...S().chests], max: { maxHealth: S().maxHealth, maxMana: S().maxMana } };
    p = await play(h);
    p.seconds(0.1);
    landed = notStanding(p.body());
    p.seconds(1.4);
  });
  afterAll(() => p?.leave());

  it('opens with everything the player had', () => {
    expect(opened).toEqual({ kind: 'world', id: save.id });
    const was = asItWas(save);
    const now = CHANGED[name]?.(was) ?? was;
    expect(open.saved).toEqual(save.progression && !save.progression.runeBook ? thePowers(now) : now);
    expect(open.max).toEqual(deriveMaxStats(S().level, S().getEffectiveAttributes()));
  });

  it('shows all of it in the bag, and nothing the game no longer has', () => {
    const bags = [...Object.values(S().inventory), ...open.chests.map(([, chest]) => chest.inventory)];
    expect(bags.flatMap(Object.keys).filter((thing) => GONE.includes(thing))).toEqual([]);
    const { container, unmount } = render(<Inventory onClose={() => {}} />);
    const shown = [...container.querySelectorAll('[data-item]')].map((e) => e.dataset.item);
    expect(shown).toEqual(expect.arrayContaining(Object.keys(S().inventory.blocks).filter((k) => S().inventory.blocks[k] > 0)));
    unmount();
  });

  it('keeps every chest, or hands its things back where a mission took the ground from under it', () => {
    for (const [at, chest] of open.chests) {
      const { x, y, z } = cellOf(at);
      if (!takenByMission(x, y, z)) { expect(S().chests.get(at)).toEqual(chest); continue; }
      expect(S().chests.has(at)).toBe(false);
      for (const [thing, n] of Object.entries(chest.inventory)) expect(S().inventory.blocks[thing], thing).toBeGreaterThanOrEqual((open.bag[thing] ?? 0) + n);
    }
  });

  it('keeps the quests done, goes on with the rest, and pays what was waiting', () => {
    const log = save.questState ?? { quests: [], completedQuestIds: [] };
    const { quests } = S().questState, done = S().questState.completedQuestIds;
    expect(done).toEqual(expect.arrayContaining(log.completedQuestIds));
    for (const q of log.quests) {
      if (GONE_QUESTS.includes(q.id)) expect(quests.map((x) => x.id)).not.toContain(q.id);
      else if (q.completed) expect(done, 'a quest done and not yet claimed').toContain(q.id);
      else expect(quests.find((x) => x.id === q.id)?.progress, q.id).toBe(q.progress);
    }
    expect(quests.filter((q) => !q.claimed)).toHaveLength(3);
  });

  it('stands them on ground where they were', () => {
    const at = p.body(), was = save.player_data.position;
    expect([landed, notStanding(at)], JSON.stringify(at)).toEqual([null, null]);
    expect(Math.hypot(at.x - was.x, at.z - was.z)).toBeLessThan(2);
    expect(at.y).toBeGreaterThan(was.y - 1.5);
  });

  it('keeps the walls of every mission, and each can be started', () => {
    // The Delete Tool takes back what they built, and a wall that stands now where they once built is not theirs.
    const asked = p.io.sent.length;
    useGameStore.setState({ buildingMode: 'delete' });
    for (const [key, id] of save.world_data.blocks) if (id && inWall(key)) p.pick(cellOf(key));
    useGameStore.setState({ buildingMode: 'single' });
    const took = p.io.sent.slice(asked).flatMap((m) => m.payload.cells).map((c) => `${c.x}_${c.y}_${c.z}`);
    expect(took.filter(inWall), 'the Delete Tool took a mission\'s stone').toEqual([]);
    const before = S().worldBlocks, walled = [];
    for (const run of Object.values(missionRuns())) {
      const wall = wallOf(sitesHere()[run.id]);
      if (wall) { walled.push(run.id); p.pick(wall); }
      expect(S().worldBlocks, `${run.id}: a pick took its stone`).toBe(before);
      // The Lantern Road is a lantern at the gate until it carries them up, once their first night is told.
      if (run.id === 'lanterns') { p.goTo(run.post()); expect(run.goal(), 'the lantern at the gate').toBe(settled(S()) ? 'mission.lanterns.go.post' : null); continue; }
      // The giant's island is the pirates' till their map has been followed to it, and the Rift speaks only under its beam: beside that, whoever is
      // bringing the pup home is on their way home.
      p.goTo(run.id === 'rift' ? toWorld(sitesHere().rift, BEAM.x, BEAM.z) : run.middle());
      const has = run.id === 'giant' ? missionRuns().maps : run;
      expect(S().missionHere).toBe(has.id);
      if (!has.record().done) expect(has.goal(), `${run.id} asks nothing`).toMatch(new RegExp(`^mission\\.${has.id}\\.`));
    }
    expect(walled).toEqual(expect.arrayContaining(['bell', 'mirror']));
  });

  it('lets them be hurt, fall and rise', () => {
    const full = S().playerHealth, fell = p.body();
    p.hurt(12);
    expect(S().playerHealth).toBeLessThan(full);
    expect(S().isAlive).toBe(true);
    p.hurt(1e6);
    expect(S().isAlive).toBe(false);
    p.rise();
    expect(S().isAlive).toBe(true);
    expect(S().playerHealth).toBe(S().maxHealth);
    const rose = p.body(), up = notStanding(rose);
    p.seconds(1.4);
    expect([up, notStanding(p.body())], JSON.stringify(rose)).toEqual([null, null]);
    const lights = [{ x: 0, z: 0 }, ...litLights(S()), p.door(fell)].filter(Boolean); // the Hearth, a light of theirs, or the door of the mission they fell in
    expect(Math.min(...lights.map((l) => Math.hypot(l.x - rose.x, l.z - rose.z)))).toBeLessThan(12);
  });

  it('lets them strike, dig and build', () => {
    const { x, y, z } = p.body();
    // Two metres off to some side: a wall of the village may stand on the others, and it is not theirs to dig.
    const round = [[0, 2], [2, 0], [-2, 0], [0, -2]].map(([dx, dz]) => ({ x: x + dx, y: y - 0.9, z: z + dz }));
    const held = S().selectedBlock;
    const dug = () => [...S().worldBlocks.values()].filter((id) => id === 0).length;
    const left = () => S().inventory.blocks[held];
    let was = dug();
    const ahead = round.find((at) => p.press(at, 0) === 'mine');
    expect(ahead, 'nothing to dig on any side').toBeDefined();
    expect(dug()).toBe(was + 1);
    was = left();
    S().setSelectedBlock(held); // a block is placed once it is in hand (input/inHand.ts)
    expect(p.press(ahead, 2)).toBe('place');
    expect(left()).toBe(was - 1);
    p.mobs.push({ id: 1, type: 'zombie', health: 40, maxHealth: 40, position: { x, y, z: z - 1.5 } });
    expect(p.press({ x, y: y + 6, z: z - 4 }, 0)).toBe('attack');
    expect(p.blows.length).toBeGreaterThan(0);
    for (const blow of p.blows) expect(blow).toBeGreaterThan(0);
  });

  it('gives back every block they had placed or dug, and none in a mission\'s wall', () => {
    const record = [...S().worldBlocks], walls = save.world_data.blocks.filter(([key]) => inWall(key));
    let found;
    p.io.editCells({ blockType: 0, cells: [...record, ...walls].map(([key]) => cellOf(key)) }, (_applied, _recordable, broken) => {
      found = new Map(broken.map((b) => [`${b.x}_${b.y}_${b.z}`, b.blockType]));
    });
    expect(record.map(([key]) => [key, found.get(key) ?? 0])).toEqual(record);
    expect(walls.filter(([key, id]) => (found.get(key) ?? 0) === id), 'a wall is as they had dug or built there').toEqual([]);
    // All of them but where a mission's wall stands now.
    expect(save.world_data.blocks.filter(([key]) => !S().worldBlocks.has(key) && !inWall(key))).toEqual([]);
  });

  it('saves again, and that save opens the same', () => {
    expect(numbersIn(buildSaveData(S())).filter(([, n]) => !Number.isFinite(n))).toEqual([]);
    useGameStore.setState(DAYS_LATER);
    const kept = () => Object.fromEntries(PERSISTED_KEYS.filter((k) => !['maxHealth', 'maxMana'].includes(k)).map((k) => [k, S()[k]]));
    const left = kept(), at = p.body();
    leave();
    p.leave();
    p = null;
    expect(boot()).toEqual({ kind: 'world', id: save.id });
    // The crates that lay on the ground come home in the bag.
    const inventory = { ...left.inventory, blocks: { ...left.inventory.blocks, 'Weapon Crate': (left.inventory.blocks['Weapon Crate'] ?? 0) + DAYS_LATER.cratesOut } };
    expect(kept()).toEqual({ ...left, bossActive: false, inventory, cratesOut: 0, questState: { ...left.questState, spine: DAYS_LATER.questSpine } });
    expect(S().resumeSpawn.y).toBeCloseTo(at.y, 1);
  });

  it('throws nothing', () => expect(problems.mock.calls).toEqual([]));
});
