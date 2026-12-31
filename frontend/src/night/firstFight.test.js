import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFirstFight, PACK } from './firstFight.js';
import { CRATE, liveCrates } from '../game/crates.js';
import { hushed, toNotification, waits } from '../ui/notifications.js';

/** As long as the light of one who falls beside the fire is on its way to it. */
const LIGHTS_MS = 2100;
let t, state, mobs, fight, drops, revealed, id;
const player = { x: 0, y: 51, z: 0, dx: 0.7, dz: 0.7 };
const run = (ms) => { for (let u = 0; u < ms; u += 250) { t += 250; fight.tick(); } };
const kill = (e) => { e.health = 0; fight.fell(e, [e.position.x, 51, e.position.z]); mobs.splice(mobs.indexOf(e), 1); };
const start = (over = {}) => {
  t = 1000; id = 0; mobs = []; drops = []; revealed = [];
  state = {
    hearthLit: false, inventory: { blocks: {} }, crates: { opened: 0 }, notices: [], showCrates: false,
    addNotification: (m) => state.notices.push(m),
    setShowCrates: (v) => { state.showCrates = v; },
    spawnMob: vi.fn((x, z, type, _y, opts) => { mobs.push({ id: ++id, type, health: 100, position: { x, y: 51, z }, ...opts.tag }); return id; }),
    ...over,
  };
  fight = makeFirstFight({
    getState: () => state, playing: () => true, now: () => t, player: () => player, mobs: () => mobs,
    kindle: () => { state.hearthLit = true; }, drop: (at) => drops.push(at), crate: () => (drops[0] ? { x: drops[0][0], z: drops[0][2] } : null), waits: () => !!state.waits, owe: (first) => { state.crates = { ...state.crates, first: first || undefined }; }, coach: (line, at) => { state.coach = line; state.at = at && { ...at }; }, reveal: (e) => revealed.push(e.type),
  });
};
beforeEach(() => start());

describe('the first fight', () => {
  it('asks one thing at a time, and nothing once it is over', () => {
    run(1500);
    expect(state.coach).toBe('coach.husk');
    kill(mobs[0]);
    state.ember = 100;
    run(LIGHTS_MS + 500);
    expect(state.coach).toBe('coach.roar');
    state.beastFormActive = true;
    run(250);
    expect(state.coach).toBe('coach.beast');
    state.beastFormActive = false;
    run(250);
    expect(state.coach, 'told to do again what they have just done').toBe('coach.pack');
    for (let i = 0; i < 30 && fight.stage() === 'pack'; i++) { run(1000); for (const e of [...mobs]) if (e.type !== 'moss_brute') kill(e); }
    run(3000);
    expect(state.coach, 'what has come, before what to do about it').toBe('coach.brute.name');
    run(3000);
    expect(state.coach).toBe('coach.brute');
    kill(mobs.find((e) => e.type === 'moss_brute'));
    run(500);
    expect(state.coach).toBe('coach.crate');
    state.waits = true; run(100);
    expect(state.coach, 'it says to strike what takes no blow').toBe('coach.pack');
    state.waits = false;
    state.inventory.blocks[CRATE] = 1;
    run(4000);
    state.showCrates = false;
    run(4000);
    expect([fight.stage(), state.coach]).toEqual(['done', null]);
  });

  it('holds back what can be told later, and lets the rest be heard', () => {
    const of = (key, type) => { const n = toNotification(key, type); return [hushed(n, 'coach.pack'), waits(n, 'coach.pack')]; };
    expect(of('notice.achievementUnlocked', 'achievement')).toEqual([true, false]);
    expect(of('notice.questComplete', 'quest')).toEqual([false, true]);
    expect(of('notice.element.frost', 'success')).toEqual([false, true]);
    expect(of('a plain line', 'success')).toEqual([false, false]);
    expect(waits(toNotification('notice.element.frost'), null)).toBe(false);
    // Nobody has told a new player of bounties, so neither is what one pays.
    expect(['notice.questComplete', 'notice.questReward'].map((key) => [true, false].map((early) => hushed(toNotification(key, 'reward'), null, early)))).toEqual([[true, false], [true, false]]);
    // Before the first night the first two powers are enough to learn.
    expect(['notice.element.frost', 'notice.rune', 'notice.bind'].map((key) => waits(toNotification(key), null, true))).toEqual([false, true, true]);
  });

  it('one husk comes at once from where the player looks, and nothing more until it falls', () => {
    run(8000);
    expect(mobs).toHaveLength(1);
    expect(mobs[0].isAggro).toBe(true);
    expect(mobs[0].position.x).toBeGreaterThan(5);
    expect(mobs[0].position.z).toBeGreaterThan(5);
  });

  it('its fire flies to the brazier and lights the Hearth', () => {
    run(2000);
    kill(mobs[0]);
    expect(state.hearthLit).toBe(false);
    run(1000);
    expect(state.hearthLit, 'lit before its light is there').toBe(false);
    run(LIGHTS_MS);
    expect(state.hearthLit).toBe(true);
  });

  it('then a pack, then a brute, whose crate is there to pick up and opens by itself once it is quiet', () => {
    run(2000);
    kill(mobs[0]);
    run(9000);
    expect(mobs.map((e) => e.type)).toEqual([...PACK]);
    while (mobs.length > 1) kill(mobs[0]);
    run(3000);
    const brute = mobs.find((e) => e.type === 'moss_brute');
    expect(brute).toBeTruthy();
    kill(brute);
    run(250);
    expect(revealed, 'nobody was shown what a brute is').toEqual(['moss_brute']);
    const [x, , z] = drops[0], far = Math.hypot(brute.position.x, brute.position.z);
    expect([drops.length, Math.hypot(x, z)], 'slain from afar, it left its crate out there').toEqual([1, expect.closeTo(Math.min(5, far), 3)]);
    expect([state.at?.x ?? x, state.at?.z ?? z]).toEqual([x, z]);
    state.inventory.blocks[CRATE] = 1;
    mobs[0].position = { x: 3, y: 51, z: 0 };
    run(1000);
    expect(state.showCrates, 'the crate opened with a monster at the player').toBe(false);
    kill(mobs[0]);
    run(500);
    expect(state.showCrates).toBe(true);
    state.showCrates = false;
    run(3000);
    expect(fight.stage()).toBe('done');
    expect(drops).toHaveLength(1);
  });

  it('a Hearth lit by hand brings the pack too, and a world that was never cold gets none of it', () => {
    run(2000);
    state.hearthLit = true;
    run(4000);
    expect(mobs.length).toBeGreaterThan(2);
    start({ hearthLit: true });
    run(60000);
    expect(mobs).toHaveLength(0);
  });

  it('a page opened again takes the fight up where the crate can still be won, till it is', () => {
    const reload = () => start({ ...state, crates: liveCrates(JSON.parse(JSON.stringify(state.crates))) });
    run(2000);
    kill(mobs[0]);
    run(3000);
    reload();
    expect(fight.stage(), 'the pack, the brute and the crate never come').toBe('pack');
    run(6000);
    while (mobs.length > 1) kill(mobs[0]);
    run(3000);
    kill(mobs.find((e) => e.type === 'moss_brute'));
    mobs.length = 0;
    state.inventory.blocks[CRATE] = 1;
    reload();
    run(500);
    expect(state.showCrates).toBe(true);
    state.showCrates = false;
    reload();
    expect(fight.stage(), 'the whole fight a second time').toBe('done');
  });

  it.each([['husk', 'zombie'], ['brute', 'moss_brute']])('walked away from, the %s holds nothing back, and comes again by the fire', (stage, type) => {
    run(2000);
    if (stage === 'brute') { kill(mobs[0]); run(9000); while (mobs.length) kill(mobs[0]); run(6000); }
    expect([fight.stage(), state.coach, mobs.map((e) => e.type)]).toEqual([stage, `coach.${stage}`, [type]]);
    player.x = 160;
    try {
      run(500);
      expect(state.coach, 'nobody is there to be told of').toBeNull();
      mobs.length = 0; // as the world drops what is a hundred metres behind
      run(60000);
      expect([mobs.length, state.coach]).toEqual([0, null]);
    } finally { player.x = 0; }
    run(500);
    expect([state.coach?.startsWith(`coach.${stage}`), mobs.map((e) => e.type)]).toEqual([true, [type]]);
    run(20000);
    expect(mobs, 'one, and no more').toHaveLength(1);
    kill(mobs[0]);
    run(LIGHTS_MS);
    expect(fight.stage()).toBe(stage === 'brute' ? 'crate' : 'pack');
  });

  it('a place that takes nobody is passed over for one beside it', () => {
    let calls = 0;
    const put = state.spawnMob;
    state.spawnMob = (...a) => (++calls < 3 ? null : put(...a));
    run(2000);
    expect(mobs).toHaveLength(1);
  });
});
