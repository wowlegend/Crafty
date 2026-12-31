/**
 * A mid-game: a player's first few days, played through the game's own hooks, store and terrain worker, and saved the way
 * App saves it. write-save.mjs runs it on today's code or on an older checkout's, so it asks for each part of the game
 * and does without what that version had not yet.
 */

/** Where things were built, the same places in every save. Two are where a mission stands today and was open land before. */
const HUT = { x: 9, z: 10 };
const PIER = { x: -99, z: 28 };
const BELL_MINE = { x: 140, z: 54, floor: 41, long: 14 };
const MIRROR_TOWER = { x: 270, z: -116, top: 92 };

export async function midGame({ load, renderHook, act, three, stand, dragon }) {
  const { useGameStore: store } = await load('store/useGameStore.jsx');
  const { GameMethods } = await load('GameMethods.js');
  const S = () => store.getState();
  const wait = (ms) => act(() => new Promise((r) => { setTimeout(r, ms); }));
  const at = (x, y, z) => act(() => {
    const body = { x: x + 0.5, y, z: z + 0.5 };
    S().setPlayerPosition({ x: Math.round(body.x), y: Math.round(y + 0.67), z: Math.round(body.z) });
    store.setState({ playerRigidBodyRef: { current: { translation: () => body, nextTranslation: () => body, setTranslation: () => {}, setLinvel: () => {}, numColliders: () => 0, collider: () => ({ halfHeight: () => 0.5, radius: () => 0.4 }) } } });
  });

  // The page: the hooks App mounts, and the chunks that come after the world is built.
  const { useQuestSystem } = await load('quests/useQuestSystem.js') ?? await load('QuestSystem.jsx');
  const { useSimpleExperience } = await load('systems/SimpleExperienceSystem.jsx') ?? await load('SimpleExperienceSystem.jsx');
  const { useSurvivalMode } = await load('world/survivalSystem.js');
  const { useBossSystem } = await load('dragon/encounter.ts');
  const upgrades = await load('world/spellUpgrades.js');
  const page = renderHook(() => {
    useSimpleExperience();
    useSurvivalMode(store((s) => s.isDay));
    useBossSystem(store((s) => s.level));
    return { quests: useQuestSystem(), spells: upgrades?.useSpellUpgrades() };
  }).result;
  (await load('input/inputState.js')).setActive(true); // the world stands still for a player who is not at the keys
  await act(async () => {
    S().markGameStarted?.();
    (await load('night/night.js'))?.installNight();
    (await load('missions/missions.js'))?.installMissions();
    (await load('creatures/creatureLoader.js'))?.loadCreatures();
  });
  await wait(50);
  const squad = await load('world/squadPersistence.js');
  squad?.installSquadPersistence(store);

  const world = await terrain({ load, store, act, Vector3: three.Vector3 });

  // Fights: every kill is told as a sword's is, and pays the experience the spawner pays.
  const { emitMobKill } = await load('game/mobKillBus.js');
  GameMethods.spawnLootDrop = (item) => S().addToInventory(item, 1);
  const slay = (type, n, xp) => { for (let i = 0; i < n; i++) act(() => { emitMobKill(type, { x: 20, y: 50, z: 20 }, 'player'); S().grantXP(xp, type); }); };
  const claim = () => act(() => { for (const q of page.current.quests.quests) if (q.completed && !q.claimed) page.current.quests.claimQuest?.(q.id); });
  const talk = (role) => act(() => { S().spineTalk?.(role, role); S().spineTalk?.(role, role); });

  // The first day. Pike asks for a kill, the hut goes up, and the first mine goes down.
  talk('guide');
  slay('zombie', 6, 40);
  talk('guide');
  claim();
  const { x: hx, z: hz } = HUT;
  for (let y = 4; y > 0; y--) world.dig(hx + 1, world.ground(hx + 1, hz + 1) - 1, hz + 1);
  world.stock({ wood: 90, stone: 90, dirt: 60, sand: 12, coal: 8, iron: 14, gold: 6, diamond: 9 });
  const floor = world.ground(hx, hz);
  for (let i = 0; i < 5; i++) for (const h of [0, 1]) {
    if (i !== 2) world.put('wood', hx + i, floor + h, hz - 2);
    world.put('stone', hx - 1, floor + h, hz - 1 + i);
  }
  talk('smith');
  const { forgeOffers } = await load('game/forge.js') ?? {};
  const forge = (give) => act(() => { const o = forgeOffers?.(S()).find((f) => f.give === give); if (o) S().buyForgeOffer(o); });
  act(() => S().addCoins(400));
  for (const thing of ['Wooden Shield', 'chest', 'chest', 'lantern', 'glass', 'cobblestone']) forge(thing);
  talk('smith');
  world.put('glass', hx + 2, floor + 1, hz - 2);
  world.put('cobblestone', hx + 4, floor, hz + 3);
  world.put('lantern', hx + 2, floor, hz + 4);
  world.stock({ chest: 2 });
  const chest = world.put('chest', hx + 1, floor, hz + 2);
  act(() => { for (const [item, n] of [['stone', 12], ['iron', 3], ['Health Potion', 1], ['crystals', 3], ['Rotten Flesh', 1]]) S().transferItem(chest, item, n, 'to_chest'); });

  // The shore: a pier over the water, and a hole in the beach.
  for (let i = 0; i < 6; i++) world.put('wood', PIER.x - i, 29, PIER.z);
  world.dig(PIER.x + 4, world.ground(PIER.x + 4, PIER.z) - 1, PIER.z);

  // Three nights. Each dawn pays; the clock is stepped as the game steps it.
  talk('healer');
  for (let night = 0; night < 3; night++) {
    for (let t = 0; t < 1200; t += 100) act(() => S().setGameTime((g) => g + 100));
    slay('skeleton', 3, 60);
  }
  talk('healer');
  act(() => S().setGameTime((g) => g + 150));

  // The long mine, a storeroom off it; and a tower to see the sea from. Both on land no mission had yet.
  const { x: mx, z: mz, floor: my, long } = BELL_MINE;
  for (let y = world.ground(mx, mz) - 1; y >= my; y--) world.dig(mx, y, mz);
  for (let i = 1; i < long; i++) for (const h of [1, 0]) world.dig(mx + i, my + h, mz);
  world.dig(mx + 9, my, mz - 1);
  const store2 = world.put('chest', mx + 9, my, mz - 1);
  if (S().chests.has(store2)) act(() => { S().transferItem(store2, 'gold', 2, 'to_chest'); S().transferItem(store2, 'dirt', 5, 'to_chest'); });
  const { x: tx, z: tz, top } = MIRROR_TOWER;
  const foot = world.ground(tx, tz);
  for (let y = foot; y <= top; y++) world.put('dirt', tx, y, tz);

  // What the levels paid for. The quests done since the first day are left unclaimed, where that was a key to press.
  slay('moss_brute', 5, 220);
  for (let i = 0; i < 12; i++) act(() => { S().onSpellCast?.(); S().onSpellHit?.(); });
  const { ASPECT_TREES = [] } = await load('game/talentTree.js') ?? {};
  act(() => {
    for (const { id } of ASPECT_TREES.slice(0, 2).flatMap((t) => t.nodes)) if (S().talentPoints > 1) S().spendTalentPoint(id);
    for (const stat of ['strength', 'strength', 'armor', 'agility', 'intellect']) S().allocateAttribute?.(stat);
  });
  act(() => { page.current.spells?.upgradeSpell('fireball'); });
  world.stock({ Lodestone: 1 }); // a relic, as a brute drops one
  const wear = (slot, names) => act(() => { const name = names.find((n) => S().inventory.blocks[n] > 0); if (name) S().equipItem(slot, name); });
  wear('weapon', ['Iron Sword', 'Stone Sword']);
  wear('relic', ['Lodestone']);
  forge('Lodestone');
  forge('Iron Helmet');
  wear('head', ['Iron Helmet', 'Leather Helmet']);

  // The frontier: a shrine found, its light held, and creatures met and bound.
  const { nearestShrine } = await load('world/shrines.js');
  const shrine = nearestShrine(0, 0);
  at(shrine.worldX, shrine.surfaceY + 1.9, shrine.worldZ);
  await wait(3100); // the pilgrimage looks for a shrine every three seconds
  act(() => { S().lightShrine?.(`${shrine.cx}_${shrine.cz}`); S().rewardShrine?.(`${shrine.cx}_${shrine.cz}`); });
  talk('guide'); talk('guide');
  talk('merchant');
  const { CREATURE_TYPES = [] } = await load('game/creatureIds.js') ?? {};
  act(() => {
    S().noteCreatures?.(CREATURE_TYPES.slice(0, 4), CREATURE_TYPES.slice(0, 1));
    squad?.adoptCreature?.(store, CREATURE_TYPES[0]);
  });

  // The merchant's crates and Mara's giants.
  act(() => {
    S().addCoins(900);
    while (S().buyCrate?.() && S().crates.opened < 18) S().openCrate();
    for (const name of Object.keys(S().inventory.blocks)) if (S().inventory.blocks[name] > 1) { S().forgeGiant?.(name); S().forgeGiant?.(name); }
  });
  wear('weapon', Object.keys(S().inventory.blocks).filter((n) => n.startsWith('Giant')));
  // The missions: the Sunken Bell as far as its low bell, and the Lost Pup found and won over.
  const { missionRuns } = await load('missions/live.js') ?? {};
  if (missionRuns) {
    const { act: ask } = await load('net/role.js');
    const story = (id, ...events) => { if (missionRuns()[id]) act(() => { for (const [event, arg] of events) ask(`missions.${id}`, { event, arg }); }); };
    story('bell', ['heard'], ['seen'], ['ring', 'mid'], ['ring', 'low']);
    story('pup', ['seen'], ['found'], ['pack'], ['calm'], ['calm'], ['calm']);
    await wait(300); // the missions look round four times a second
  }
  const lookout = await load('travel/lookout.ts');
  act(() => lookout?.takeKite());

  // The dragon, at its lair.
  const { blightHeartSite } = await load('world/blightHeart.js');
  const lair = blightHeartSite();
  at(lair.x + 9, world.ground(lair.x + 9, lair.z) + 0.95, lair.z);
  await wait(1700); // the lair looks for the player every second and a half
  act(() => S().damageBoss?.(dragon === 'slain' ? 1e5 : 240));
  await wait(50);

  // The day's last fight leaves a wound, and the player where they will be found.
  act(() => { store.setState({ _spawnTime: 0 }); S().damagePlayer(30, 'zombie'); S().useMana(20); S().gainEmber?.(35); });
  if (stand === 'home') at(hx + 1, floor + 0.95, hz);
  else if (stand === 'pier') at(PIER.x - 3, 30.95, PIER.z);
  else if (stand === 'bell') at(mx + 9, my + 0.95, mz);
  else if (stand === 'mirror') at(tx + 2, world.ground(tx + 2, tz + 1) + 0.95, tz + 1);
  await wait(250);
  const { savePosition } = await load('game/saveSchema.js');
  const p = S().playerRigidBodyRef.current.translation();
  act(() => S().saveActiveWorld(savePosition ? savePosition(S()) : { x: p.x, y: p.y, z: p.z }));
}

/** The world's ground and the player's two verbs on it, over that version's own terrain worker. */
async function terrain({ load, store, act, Vector3 }) {
  const S = () => store.getState();
  const { CHUNK_SIZE = 16 } = await load('world/chunkLayout.js') ?? {};
  const { idForBlock, blockForId } = await load('world/blockIds.js');
  const place = await load('world/placeAtHit.js');
  const mine = await load('world/mineAtHit.js');
  const cells = await load('world/cellEdits.js');

  const heard = [];
  let handler;
  const self = { postMessage: (m) => heard.push(m), set onmessage(fn) { handler = fn; }, get onmessage() { return handler; } };
  const inWorker = (fn) => { const was = Object.getOwnPropertyDescriptor(globalThis, 'self'); globalThis.self = self; try { return fn(); } finally { if (was) Object.defineProperty(globalThis, 'self', was); else delete globalThis.self; } };
  globalThis.self = self;
  await load('world/terrain.worker.js');
  delete globalThis.self;
  const post = (msg) => { const from = heard.length; inWorker(() => handler({ data: msg })); return heard.splice(from); };
  post({ type: 'init', payload: { seed: 12345, ground: 'smooth' } });

  const local = (x, z) => { const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE); return { cx, cz, x: x - cx * CHUNK_SIZE, z: z - cz * CHUNK_SIZE }; };
  const set = (x, y, z, blockType) => post({ type: 'update_block', payload: { ...local(x, z), y, blockType } }).find((m) => m.type === 'block_broken')?.payload.blockType ?? 0;
  const streamed = new Set();
  const stream = (x, z) => { const { cx, cz } = local(x, z); if (streamed.has(`${cx}_${cz}`)) return; streamed.add(`${cx}_${cz}`); post({ type: 'generate', payload: { cx, cz } }); };
  const WATER = 9, WOOD = 6, LEAVES = 7;
  const read = (x, y, z) => { const id = set(x, y, z, 0); if (id) set(x, y, z, id); return id; };
  const answered = (msg) => { for (const m of post(msg)) edits?.heard(m); };
  const edits = cells?.createCellEdits(answered, { onBroken: (payload) => mine.creditBrokenBlock(payload) });
  const hit = (x, y, z, face) => ({
    hitPoint: new Vector3(x + 0.5, face, z + 0.5), normal: { x: 0, y: 1, z: 0 }, direction: new Vector3(0, -1, 0), point: null,
    targetedX: x, targetedY: y, targetedZ: z, targetCoords: `${x}_${y}_${z}`,
  });

  return {
    /** The first empty height over the ground, trees aside. */
    ground(x, z) {
      stream(x, z);
      for (let y = 110; y > 1; y--) { const id = read(x, y, z); if (id && id !== WATER && id !== WOOD && id !== LEAVES) return y + 1; }
      return 1;
    },
    stock: (items) => act(() => { for (const [k, n] of Object.entries(items)) S().addToInventory(k, n); }),
    dig(x, y, z) {
      stream(x, z);
      act(() => {
        if (mine) { mine.mineAtHit(hit(x, y, z, y + 1), { post: answered, editCells: edits.request }); return; }
        // What world/Terrain.jsx did in its own mousedown before the verb had a module.
        const took = blockForId(set(x, y, z, 0));
        S().setWorldBlocks(new Map(S().worldBlocks).set(`${x}_${y}_${z}`, 0));
        if (took) S().addToInventory(took, 1);
        if (S().isDay) S().accrueResonance?.(2);
        S().onBlockBreak?.();
      });
    },
    put(name, x, y, z) {
      stream(x, z);
      const key = `${x}_${y}_${z}`;
      act(() => {
        S().setSelectedBlock(name);
        if (idForBlock(name) == null) return;
        if (place) { place.placeAtHit(hit(x, y - 1, z, y), { editCells: edits.request }); return; }
        if (!S().consumeForPlacement(name)) return;
        set(x, y, z, idForBlock(name));
        S().setWorldBlocks(new Map(S().worldBlocks).set(key, idForBlock(name)));
        if (name === 'chest') store.setState({ chests: new Map(S().chests).set(key, { inventory: {}, name: 'Wooden Chest' }) });
        if (S().isDay) S().accrueResonance?.(3);
        S().onBlockPlace?.(1);
      });
      return key;
    },
  };
}
