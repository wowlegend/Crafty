import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFirstFight, PACK, SPARK_MS } from './firstFight.js';
import { CRATE } from '../game/crates.js';
import { hushed, toNotification, waits } from '../ui/notifications.js';

let t, state, mobs, fight, drops, id;
const player = { x: 0, y: 51, z: 0, dx: 0.7, dz: 0.7 };
const run = (ms) => { for (let u = 0; u < ms; u += 250) { t += 250; fight.tick(); } };
const kill = (e) => { e.health = 0; fight.fell(e, [e.position.x, 51, e.position.z]); mobs.splice(mobs.indexOf(e), 1); };
const start = (over = {}) => {
  t = 1000; id = 0; mobs = []; drops = [];
  state = {
    hearthLit: false, inventory: { blocks: {} }, crates: { opened: 0 }, notices: [], showCrates: false,
    addNotification: (m) => state.notices.push(m),
    setShowCrates: (v) => { state.showCrates = v; },
    spawnMob: vi.fn((x, z, type, _y, opts) => { mobs.push({ id: ++id, type, health: 100, position: { x, y: 51, z }, ...opts.tag }); return id; }),
    ...over,
  };
  fight = makeFirstFight({
    getState: () => state, playing: () => true, now: () => t, player: () => player, mobs: () => mobs,
    kindle: () => { state.hearthLit = true; }, drop: (item, at) => drops.push({ item, at }), coach: (line) => { state.coach = line; },
  });
};
beforeEach(() => start());

describe('the first fight', () => {
  it('asks one thing at a time, and nothing once it is over', () => {
    run(1500);
    expect(state.coach).toBe('coach.husk');
    kill(mobs[0]);
    state.ember = 100;
    run(SPARK_MS + 500);
    expect(state.coach).toBe('coach.roar');
    state.beastFormActive = true;
    run(250);
    expect(state.coach).toBe('coach.beast');
    for (let i = 0; i < 30 && fight.stage() === 'pack'; i++) { run(1000); for (const e of [...mobs]) if (e.type !== 'moss_brute') kill(e); }
    run(3000);
    expect(state.coach).toBe('coach.brute');
    kill(mobs.find((e) => e.type === 'moss_brute'));
    run(500);
    expect(state.coach).toBe('coach.crate');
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
    const from = fight.sparkAt();
    t += SPARK_MS / 2;
    expect(fight.sparkAt()).not.toEqual(from);
    run(SPARK_MS);
    expect(state.hearthLit).toBe(true);
    expect(fight.sparkAt()).toBeNull();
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
    expect(drops).toEqual([{ item: CRATE, at: [brute.position.x, 51, brute.position.z] }]);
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

  it.each([['husk', 'zombie'], ['brute', 'moss_brute']])('walked away from, the %s holds nothing back, and comes again by the fire', (stage, type) => {
    run(2000);
    if (stage === 'brute') { kill(mobs[0]); run(9000); while (mobs.length) kill(mobs[0]); run(3000); }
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
    expect([state.coach, mobs.map((e) => e.type)]).toEqual([`coach.${stage}`, [type]]);
    run(20000);
    expect(mobs, 'one, and no more').toHaveLength(1);
    kill(mobs[0]);
    run(2000);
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
