import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { computeHeight } from '../../src/world/heightAt.js';
import { homeIn } from '../../src/world/caves/where.ts';
import { CARVED, DEFAULT_WORLD_SEED, FIRST_WORLD_SEED, FROZEN, GROVED, HOLLOWED, LAW_STEP, resolveWorldSeed, SPRINGS, STACKED, TERRACED } from '../../src/world/worldSeed.js';
import { makeWorldNoise, vegRandom } from '../../src/world/worldNoise.js';
import { surfaceBlockAt, getClimateSeed, seedClimate } from '../../src/world/climate.js';
import { LAWS } from '../../src/world/law.ts';
import { greatLandmarkOf } from '../../src/world/landmarkField.ts';
import { torrentIn } from '../../src/world/torrents.ts';
import { isPlayableSeed, savedSeed } from '../../src/world/worldMint.ts';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { buildSaveData } from '../../src/game/saveSchema.js';
import { useGameStore } from '../../src/store/useGameStore';
import { joinedSave, worldPart } from '../../src/net/guestSave.ts';

// A world records its seed, and a save written before that loads the land it was played on. The numbers below are that land's: change one and every old save's
// buildings stand in the air or under the ground.

// [x, z, continent, moisture, temperature, n, baseHeight]
const HEIGHTS_12345 = [
  [0, 0, 0, 0.5108369513646619, 0.5091630486353381, 0.5, 51.5], // the Hearth's pad (heightAt.js hearthGrade)
  [17, -9, 0.08151987366981857, 0.505677373750534, 0.5160626214532358, 0.708077373654363, 51.59225131302063], // eased toward the forge's terrace, two metres nearer since the village was laid out round its fire
  [-250, 413, 0.5111495257635119, 0.2894304857691573, 0.19775751016249096, 0.3260635006754277, 47.548476132899765],
  [1024, -2048, 0.0015629169152968922, 0.7534995278487959, 0.6285983366889561, 0.28819539612280487, 53.036293548240636], // wild lands
  [3001, 2999, 0.4399494706966449, 0.5052807191914623, 0.3041716429326247, 0.42245582107340707, 60.083135319652726], // wild lands
  [37, 2453, -0.1827452823107963, 0.3302331663068586, 0.7751772501358265, 0.3788507293406991, 54.34957393363422], // highland swell + wild foothills
  [-6000, -6000, -0.4986816063921135, 0.3245501233955993, 0.38888684916697325, 0.6344836963748367, 37.65010408489104], // ocean (its shore-ramp share carries a river)
];
// [x, y, z, noise3D(x*0.04, y*0.08, z*0.04)]
const CAVES_12345 = [[0, 10, 0, -0.5572589052839505], [13, 5, -7, -0.2699902144148247], [-40, 18, 90, -0.896486407036945]];
// [x, z, salt, vegRandom]
const VEG_12345 = [[0, 0, 1, 0.6457411211449653], [17, -9, 2, 0.7205204910133034], [-250, 413, 5, 0.021442909026518464]];
/** What a carved world is by now: with rocks in its seas too (src/world/seaStacks.ts). */
const NOW = CARVED + STACKED;
const FIELDS = ['continent', 'moisture', 'temperature', 'n', 'baseHeight'];

const OPENED_ON = getClimateSeed(); // before any world is loaded or seeded here
it('the page opens on one world: the store, the worker and what the main thread knows of the land', () => {
  expect(OPENED_ON).toBe(useGameStore.getInitialState().worldSeed);
});

describe("seed 12345 builds today's terrain", () => {
  it('the default seed is 12345, and an absent or corrupt seed resolves to it', () => {
    expect(DEFAULT_WORLD_SEED).toBe(12345);
    for (const bad of [undefined, null, '12345', 12.5, -1, NaN, 2 ** 34, {}]) {
      expect(resolveWorldSeed(bad), `seed ${String(bad)}`).toBe(12345);
    }
    expect(resolveWorldSeed(777), 'control: a valid seed is kept').toBe(777);
    for (const word of [CARVED, CARVED + SPRINGS, CARVED + STACKED, CARVED + SPRINGS + STACKED, CARVED + STACKED + TERRACED, CARVED + SPRINGS + STACKED + FROZEN + GROVED + TERRACED + HOLLOWED]) expect(resolveWorldSeed(777 + word)).toBe(777 + word);
    expect(resolveWorldSeed(777 + CARVED + 2 * HOLLOWED), 'a word nobody has said').toBe(12345);
    expect(resolveWorldSeed(777 + SPRINGS), 'no land has springs and no carved mountains').toBe(12345);
    for (const law of [1, 2, 999]) expect(resolveWorldSeed(777 + CARVED + SPRINGS + law * LAW_STEP), `under law ${law}`).toBe(777 + CARVED + SPRINGS + law * LAW_STEP);
    expect(resolveWorldSeed(777 + SPRINGS + LAW_STEP), 'a law over no land').toBe(12345);
    expect(resolveWorldSeed(777 + 1000 * LAW_STEP)).toBe(12345);
    expect(resolveWorldSeed(0), 'control: 0 is a valid seed').toBe(0);
    expect(resolveWorldSeed(777 + 3 * CARVED), 'a later game\'s word on the same land').toBe(777 + 3 * CARVED);
  });

  it('a law that this game does not know changes nothing of the land', () => {
    for (const [plain, more] of [[FIRST_WORLD_SEED, LAWS.length * LAW_STEP], [777, LAWS.length * LAW_STEP], [777 + CARVED, LAWS.length * LAW_STEP]]) {
    const later = plain + more, a = makeWorldNoise(plain), b = makeWorldNoise(later);
    const cells = [-1, 0, 1], lies = (seed) => { seedClimate(seed); return cells.map((i) => cells.map((j) => [greatLandmarkOf(i, j), torrentIn(i, j, (x, z) => surfaceBlockAt(x, z).groundY, seed)])); };
    for (const [x, z] of [[0, 0], [130, -420], [-911, 77], [1500, 1500]]) { expect(computeHeight(b.noise2D, x, z)).toEqual(computeHeight(a.noise2D, x, z)); expect(vegRandom(later, x, z, 3)).toBe(vegRandom(plain, x, z, 3)); expect(b.noise3D(x * 0.04, 1.3, z * 0.04)).toBe(a.noise3D(x * 0.04, 1.3, z * 0.04)); }
    expect(lies(later)).toEqual(lies(plain));
    }
  });
  it('rocks in the sea move none of the great ruins', () => {
    const lies = (seed) => { seedClimate(seed); return [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => greatLandmarkOf(i, j))); };
    for (const plain of [777 + CARVED, 12345 + CARVED]) expect(lies(plain + STACKED)).toEqual(lies(plain));
  });

  it('heights, climate fields, caves and the vegetation hash match the values at 80238889', () => {
    const { noise2D, noise3D } = makeWorldNoise(DEFAULT_WORLD_SEED);
    let checked = 0;
    for (const [x, z, ...want] of HEIGHTS_12345) {
      const got = computeHeight(noise2D, x, z);
      FIELDS.forEach((f, i) => { expect(got[f], `${f} at (${x}, ${z})`).toBeCloseTo(want[i], 12); checked++; });
    }
    for (const [x, y, z, want] of CAVES_12345) { expect(noise3D(x * 0.04, y * 0.08, z * 0.04), `cave (${x},${y},${z})`).toBeCloseTo(want, 12); checked++; }
    for (const [x, z, salt, want] of VEG_12345) { expect(vegRandom(DEFAULT_WORLD_SEED, x, z, salt), `veg (${x},${z},${salt})`).toBeCloseTo(want, 12); checked++; }
    expect(checked).toBe(7 * 5 + 3 + 3);
  });

  it('control: another seed changes every pinned value but the origin', () => {
    const { noise2D, noise3D } = makeWorldNoise(777);
    for (const [x, z, ...want] of HEIGHTS_12345.slice(1)) {
      expect(computeHeight(noise2D, x, z).baseHeight, `(${x}, ${z}) did not move under seed 777`).not.toBeCloseTo(want[4], 6);
    }
    expect(computeHeight(noise2D, 0, 0).baseHeight, 'the origin is seed-blind, which is why it pins nothing').toBe(51.5);
    for (const [x, y, z, want] of CAVES_12345) expect(noise3D(x * 0.04, y * 0.08, z * 0.04)).not.toBeCloseTo(want, 6);
    for (const [x, z, salt, want] of VEG_12345) expect(vegRandom(777, x, z, salt)).not.toBeCloseTo(want, 6);
  });

  it("the main-thread climate sampler reads the world's seed", () => {
    const at = (x, z) => surfaceBlockAt(x, z).surfaceY;
    seedClimate(DEFAULT_WORLD_SEED);
    const [x, z, , , , , base] = HEIGHTS_12345[2];
    expect(at(x, z), 'SETUP: the sampler disagrees with the pinned column at 12345').toBe(Math.floor(base));
    seedClimate(777);
    const moved = HEIGHTS_12345.slice(1, 6).filter(([cx, cz, , , , , b]) => at(cx, cz) !== Math.floor(b)).length;
    seedClimate(DEFAULT_WORLD_SEED);
    expect(moved, 'the climate sampler ignored the seed').toBeGreaterThanOrEqual(3);
    expect(at(x, z), 'reseeding to 12345 did not restore the sampler').toBe(Math.floor(base));
  });
});

describe('the seed in the save', () => {
  let posted;
  const fakeWorker = () => ({ postMessage: (m) => posted.push(m) });
  const loads = () => posted.filter((m) => m.type === 'load_modifications');
  const save = (worldSeed) => {
    const s = buildSaveData(useGameStore.getInitialState(), { position: { x: 0, y: 60, z: 0 } });
    if (worldSeed === undefined) delete s.game_state.worldSeed; else s.game_state.worldSeed = worldSeed;
    return s;
  };
  beforeEach(() => {
    posted = [];
    useGameStore.setState(useGameStore.getInitialState(), true);
  });
  afterEach(() => seedClimate(DEFAULT_WORLD_SEED));

  it('a first visit writes 12345 with its mountains carved, and New World draws land of its own', () => {
    expect(buildSaveData(useGameStore.getInitialState()).game_state.worldSeed).toBe(FIRST_WORLD_SEED);
    const seen = new Set([FIRST_WORLD_SEED]);
    for (let i = 0; i < 4; i++) {
      useGameStore.getState().startNewWorld(null);
      const { worldSeed } = useGameStore.getState();
      expect(seen.has(worldSeed), 'New World gave a land already seen').toBe(false);
      seen.add(worldSeed);
      expect(isPlayableSeed(worldSeed)).toBe(true);
      expect(buildSaveData(useGameStore.getState()).game_state.worldSeed).toBe(worldSeed);
    }
  });

  it('a save written before the field loads at 12345, whatever world was open, and tells the worker so', () => {
    useGameStore.setState({ worldSeed: 777, terrainWorker: fakeWorker() });
    useGameStore.getState().loadWorldData(save(undefined));
    expect(useGameStore.getState().worldSeed).toBe(12345 + NOW);
    expect(loads(), 'SETUP: the load sent the worker nothing').toHaveLength(1);
    expect(loads()[0].payload.seed, 'the worker was not told the world\'s seed').toBe(12345 + NOW);
  });

  it('a save that holds a seed loads it, to the store, the worker and the climate sampler', () => {
    useGameStore.setState({ terrainWorker: fakeWorker() });
    const ys = () => HEIGHTS_12345.slice(1, 6).map(([x, z]) => surfaceBlockAt(x, z).surfaceY);
    const before = ys();
    useGameStore.getState().loadWorldData(save(777));
    expect(useGameStore.getState().worldSeed).toBe(777 + NOW);
    expect(loads()[0].payload.seed).toBe(777 + NOW);
    const moved = ys().filter((y, i) => y !== before[i]).length;
    expect(moved, 'the climate sampler kept the old world\'s seed').toBeGreaterThanOrEqual(3);
    expect(buildSaveData(useGameStore.getState()).game_state.worldSeed, 'the seed did not round-trip').toBe(777 + NOW);
  });

  it('a load before the world mounts hands the seed over with the pending edits', () => {
    useGameStore.getState().loadWorldData(save(777));
    expect(posted, 'SETUP: a message went out with no worker').toHaveLength(0);
    useGameStore.getState().setTerrainWorker(fakeWorker());
    expect(loads()).toHaveLength(1);
    expect(loads()[0].payload.seed).toBe(777 + NOW);
  });

  // A column of 12345's ranges, and how far carving moves its ground.
  const peak = () => {
    const [was, now] = [12345, 12345 + CARVED].map((s) => makeWorldNoise(s).noise2D), z = 1205;
    const x = Array.from({ length: 60 }, (_, i) => 2000 + i * 10).find((q) => Math.abs(columnSurface(was, q, z).groundY - columnSurface(now, q, z).groundY) > 5);
    return { x, y: Math.floor(columnSurface(was, x, z).groundY) + 1, z };
  };
  it('a world from before keeps its mountains where something was built on them or its player stands there, for good', () => {
    const { x, y, z } = peak(), built = [[`${x}_${y}_${z}`, 3]], home = [['12_53_-20', 3], ['300_50_200', 0]];
    expect(savedSeed({ worldSeed: 12345 }, home)).toEqual({ worldSeed: 12345 + NOW, landKept: false });
    expect(savedSeed({ worldSeed: 12345 }, [...home, ...built])).toEqual({ worldSeed: 12345, landKept: true });
    expect(savedSeed({ worldSeed: 12345 }, home, { x, z })).toEqual({ worldSeed: 12345, landKept: true });
    // Its friends, who bring no blocks and stand elsewhere, are told so by its save; a carved world is left as it is.
    expect(savedSeed({ worldSeed: 12345, landKept: true }, [])).toEqual({ worldSeed: 12345, landKept: true });
    expect(savedSeed({ worldSeed: 5 + CARVED }, built)).toEqual({ worldSeed: 5 + NOW, landKept: false });
  });
  // Of 777's land round home, the column that carving moves most: a great landmark near by is another's place there, and levels other ground.
  const nearHome = () => {
    const [was, now] = [777, 777 + CARVED].map((s) => makeWorldNoise(s).noise2D);
    let most = { off: 0 };
    for (let x = -496; x <= 496; x += 8) for (let z = -496; z <= 496; z += 8) {
      if (Math.hypot(x, z) >= 500) continue;
      const old = columnSurface(was, x, z).groundY, ground = columnSurface(now, x, z).groundY, off = Math.abs(old - ground);
      if (off > most.off) most = { x, z, off, old, ground };
    }
    return most;
  };
  const house = ({ x, z }, ground) => [[`${x}_${Math.floor(ground)}_${z}`, 6], [`${x}_${Math.floor(ground) + 3}_${z}`, 6], [`${x}_${Math.floor(ground) - 30}_${z}`, 0]];
  it('a house near home keeps its ground, and one that was moved off it for a week has it back', () => {
    const spot = nearHome(), old = house(spot, spot.old), begun = '2026-12-24T09:00:00.000Z';
    expect(spot.off, 'SETUP: nothing near home moves').toBeGreaterThan(2);
    expect(savedSeed({ worldSeed: 777 }, old, null, begun)).toEqual({ worldSeed: 777, landKept: true });
    expect(savedSeed({ worldSeed: 777 + CARVED }, old, null, begun)).toEqual({ worldSeed: 777, landKept: true });
    // Built since on the ground it has now, or a world that was carved from its first day: left as it is.
    expect(savedSeed({ worldSeed: 777 + CARVED }, house(spot, spot.ground), null, begun)).toEqual({ worldSeed: 777 + NOW, landKept: false });
    expect(savedSeed({ worldSeed: 777 + CARVED }, old, null, '2026-12-25T01:00:00.000Z')).toEqual({ worldSeed: 777 + NOW, landKept: false });
    expect(savedSeed({ worldSeed: 777 + CARVED }, old)).toEqual({ worldSeed: 777 + NOW, landKept: false });
    // Asked at the first load alone, and of the player's own world: a friend's page takes the host's land as it is.
    const turned = { ...save(777 + CARVED), created_at: begun, world_data: { blocks: old } }, load = (s) => { useGameStore.getState().loadWorldData(s); return useGameStore.getState().worldSeed; };
    expect(load(turned)).toBe(777 + NOW);
    delete turned.game_state.landAsked;
    expect(load(joinedSave(turned, worldPart(turned), { x: 0, y: 60, z: 0 }, 'slot'))).toBe(777 + CARVED);
    expect(load(turned)).toBe(777);
    expect(buildSaveData(useGameStore.getState()).game_state).toMatchObject({ worldSeed: 777, landKept: true, landAsked: true });
  });
  it('a world from before the warm springs has none, one made in the hours when every world had them keeps them, and a friend stands in the host\'s', () => {
    const seed = 777 + CARVED, load = (s) => { useGameStore.getState().loadWorldData(s); return useGameStore.getState().worldSeed; };
    const made = (created_at) => { const s = { ...save(seed), created_at }; delete s.game_state.springsAsked; return s; };
    expect([undefined, '2026-12-30T12:00:00.000Z', '2026-12-31T06:00:00.000Z', '2027-01-02T00:00:00.000Z'].map((at) => load(made(at)))).toEqual([seed, seed, seed + SPRINGS, seed + SPRINGS].map((s) => s + STACKED));
    // A page that was open all day makes them so still. One that says its springs were settled is believed: an older land begun again today.
    const again = made('2026-12-31T20:00:00.000Z');
    again.game_state.springsAsked = true;
    expect(load(again)).toBe(seed + STACKED);
    const now = made('2026-12-31T06:00:00.000Z'), later = load(now);
    expect(load({ ...buildSaveData(useGameStore.getState()), created_at: '2026-12-30T12:00:00.000Z' }), 'once it is said it stays').toBe(later);
    expect([seed, later].map((s) => load(joinedSave(now, worldPart(save(s)), { x: 0, y: 60, z: 0 }, 'slot')))).toEqual([seed, later]);
  });
  it('a cave that somebody lit and was saved in stays open in a world made with it, and is open again where a load had shut it', () => {
    const seed = 777 + CARVED, [cave] = homeIn(makeWorldNoise(seed).noise2D), n = cave.nodes[Math.floor(cave.nodes.length / 2)], [x, y, z] = [n.x, n.y, n.z].map(Math.round);
    const shut = (created_at, over) => { const s = { ...save(seed), created_at, world_data: { blocks: [[`${x}_${y + 1}_${z}`, 16]] } }; delete s.game_state.springsAsked; s.player_data.position = { x, y: y + 1, z }; Object.assign(s.game_state, { cavesShut: [], ...over }); useGameStore.getState().loadWorldData(s); return useGameStore.getState().cavesShut; };
    expect(shut('2026-12-31T06:00:00.000Z')).toEqual([]);
    expect(shut('2026-12-31T06:00:00.000Z', { worldSeed: seed + SPRINGS, springsAsked: true, cavesShut: [cave.id] })).toEqual([]);
    expect(shut('2026-12-24T09:00:00.000Z', { landAsked: true, cavesShut: [cave.id] }), 'an older world does without those it was built over').toEqual([cave.id]);
  });
  it('the home valley is the same land, carved or not', () => {
    const [was, now] = [12345, 12345 + CARVED].map((s) => makeWorldNoise(s).noise2D);
    for (let x = -340; x <= 340; x += 17) for (let z = -340; z <= 340; z += 17) expect(columnSurface(now, x, z)).toEqual(columnSurface(was, x, z));
  });
});

describe('the terrain worker builds from the seed it is given', () => {
  // The worker module assigns self.onmessage at import, so it runs here behind a stand-in `self` that records what it
  // posts. A chunk's vertex positions are its geometry; equal bytes are the same terrain.
  let posted;
  let send;
  beforeAll(async () => {
    posted = [];
    let handler;
    globalThis.self = { postMessage: (m) => posted.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
    await import('../../src/world/terrain.worker.js');
    send = (type, payload) => handler({ data: { type, payload } });
  });
  // Columns of two chunks, probed from the caves up through the ground to the air over it.
  const PROBES = [[2, -3], [2, 153]].flatMap(([cx, cz]) => [0, 5, 10, 15].flatMap((x) => [2, 5, 8, 28, 46, 50, 54, 59].map((y) => ({ x: cx * 16 + x, y, z: cz * 16 + ((x * 7) % 16) }))));
  // Taking them all out in one batch tells what each was; air and water are not taken, and read as nothing. One by one, each had its chunk meshed.
  const readVoxels = () => {
    posted.length = 0;
    send('edit_cells', { id: 1, blockType: 0, cells: PROBES });
    const { applied, broken } = posted.find((m) => m.type === 'cells_edited').payload, was = PROBES.map(() => 0);
    applied.forEach((i, n) => { was[i] = broken[n].blockType; });
    return was;
  };
  // The probes are block edits the worker keeps across a re-seed; a load with no seed field drops them and keeps the
  // seed.
  const clearEdits = () => send('load_modifications', { modifications: [] });

  it('unseeded, seeded 12345 at init and on a world load it builds one world; 777 another; back to 12345, the first again', () => {
    send('init', {});
    const first = readVoxels();
    expect(new Set(first).size, 'SETUP: the probes meet nothing but air').toBeGreaterThanOrEqual(4);
    clearEdits();
    send('init', { seed: 12345 });
    expect(readVoxels()).toEqual(first);
    clearEdits();
    send('load_modifications', { modifications: [], seed: 12345 });
    expect(readVoxels()).toEqual(first);
    clearEdits();
    send('load_modifications', { modifications: [], seed: 777 });
    expect(readVoxels().filter((id, i) => id !== first[i]).length, 'the seed did not reach the worker').toBeGreaterThanOrEqual(15);
    clearEdits();
    send('init', { seed: 12345 });
    expect(readVoxels()).toEqual(first);
  });
});
