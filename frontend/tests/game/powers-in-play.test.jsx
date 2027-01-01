// @vitest-environment jsdom
// The powers as the game runs them: the real rig, its door, the real wounds, over a flat floor and a body that stands where it is put.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const h = vi.hoisted(() => ({ frames: new Set(), camera: null, physics: null }));
vi.mock('@react-three/rapier', () => ({ useRapier: () => h.physics }));
vi.mock('@react-three/fiber', async (orig) => {
  const R = await import('react');
  return {
    ...(await orig()),
    useFrame: (cb) => { const r = R.useRef(cb); r.current = cb; R.useEffect(() => { const f = (...a) => r.current(...a); h.frames.add(f); return () => h.frames.delete(f); }, []); },
    useThree: (sel) => (sel ? sel({ camera: h.camera }) : { camera: h.camera }),
  };
});
vi.mock('../../src/audio/SoundManager', () => ({ useGameSounds: () => ({ playHit: () => {} }) }));
vi.mock('../../src/powers/fx/draw.ts', () => ({ makeFx: () => ({ step() {}, send() {}, dispose() {}, group: {} }) }));
vi.mock('../../src/powers/fx/held.ts', () => ({ useHeldPowers: () => () => {} }));
vi.mock('../../src/render/lightPool.jsx', () => ({ PooledLight: () => null }));
vi.mock('../../src/powers/fx/WornDragon.tsx', () => ({ WornDragon: () => <i data-testid="dragon-body" /> }));

const { ecs, mobsQuery } = await import('../../src/ecs/world.ts');
const { GameMethods } = await import('../../src/GameMethods.ts');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive } = await import('../../src/input/inputState.ts');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.ts');
const { EVENTS, emit, on } = await import('../../src/game/eventBus.ts');
const { freezeMob } = await import('../../src/game/frost.ts');
const { stepSlides } = await import('../../src/game/mobSlide.ts');
const { mobEntity } = await import('../../src/game/mobTypes.ts');
const { weaponMoves } = await import('../../src/game/weapons.ts');
const { CombatSystem } = await import('../../src/systems/CombatSystem.tsx');
const { PowersRig } = await import('../../src/powers/PowersRig.tsx');
const { MANA, lightBlade } = await import('../../src/powers/caster.ts');
const { canLift } = await import('../../src/powers/bodies.ts');
const { COST, QUICK_SHARE } = await import('../../src/powers/elements.ts');
const { playerBlow } = await import('../../src/combat/damage.ts');
const { breakIt, lightUp } = await import('../../src/powers/deeds.ts');
const { burning, charged, hanging, iced } = await import('../../src/powers/states.ts');
const { gain, wearRune } = await import('../../src/powers/book.ts');
const { HOLD_MS, hand, held } = await import('../../src/powers/spells.ts');
const { AWAKENS, GREATS } = await import('../../src/motion/casts.ts');
const { holes, orbs } = await import('../../src/powers/fields.ts');
const { plant, seeds } = await import('../../src/powers/runes/wild.ts');
const { flights, patches } = await import('../../src/powers/stage.ts');
const { awake } = await import('../../src/powers/build.ts');
const { deeds: feet } = await import('../../src/game/playerDeeds.ts');
const { bossCombat } = await import('../../src/game/bossCombat.ts');
const { resetArms, stepArms } = await import('../../src/arms/armsWorld.ts');
const { landStrike } = await import('../../src/arms/strike.ts');

const S = () => useGameStore.getState();
beforeAll(async () => { await RAPIER.init(); h.physics = { rapier: RAPIER, world: new RAPIER.World({ x: 0, y: 0, z: 0 }) }; });
const at = { x: 0, y: 0.95, z: 0 };
const body = { translation: () => ({ ...at }) };
const FIRE = 0, FROST = 1, STORM = 2, VOID = 3;
let id = 0, sounds = [];
const mob = (type, x, z, more = {}) => {
  const e = mobEntity(type, ++id, new THREE.Vector3(x, 0.5, z));
  Object.assign(e, { isAggro: true, health: 1e4 }, more);
  ecs.add(e);
  return e;
};
const run = (ms, step = 16) => {
  for (let t = 0; t < ms; t += step) act(() => {
    vi.advanceTimersByTime(step);
    tickWorldClock(performance.now());
    h.camera.position.set(at.x, at.y + 0.7, at.z);
    h.camera.updateMatrixWorld(true);
    for (const f of [...h.frames]) f({ camera: h.camera, clock: { elapsedTime: performance.now() / 1000 } }, step / 1000);
    stepSlides(mobsQuery.entities, step / 1000);
    stepArms(step / 1000, at);
  });
};
const look = (x, y, z) => { h.camera.position.set(at.x, at.y + 0.7, at.z); h.camera.lookAt(x, y, z); run(32); };
const swing = (heavy, n = 0) => {
  const moves = weaponMoves(S().equipment?.weapon);
  landStrike({ moves, shape: moves.shapes[n], heavy: heavy ? moves.heavy : null, dealt: 40, isCrit: false, sparkType: 'physical', last: true }, { camera: h.camera, body, wallAt: (_d, r) => r });
};
const wear = (...runes) => useGameStore.setState((s) => ({ runeBook: runes.reduce((b, r) => gain(b, r, 9), { ...s.runeBook, worn: {} }) }));
const press = (n) => act(() => GameMethods.powers.press(n)), release = (n) => act(() => GameMethods.powers.release(n));
const heard = (name) => sounds.filter((s) => s === name).length;

beforeEach(() => {
  vi.useFakeTimers();
  sounds = [];
  Object.assign(at, { x: 0, y: 0.95, z: 0 });
  h.camera = new THREE.PerspectiveCamera();
  h.camera.position.set(0, 1.65, 0);
  h.camera.lookAt(0, 1.2, -10);
  useGameStore.setState(useGameStore.getInitialState(), true);
  useGameStore.setState({
    isAlive: true, gameStarted: true, level: 9, mana: 100, maxMana: 100, getMobGroundLevel: () => 0, playerRigidBodyRef: { current: body }, playerPosition: { x: 0, y: 1.6, z: 0 },
    addNotification: vi.fn(), playSpatialSound: (name) => sounds.push(name), runeBook: { ...S().runeBook, open: ['fire', 'frost', 'storm', 'void'] },
  });
  GameMethods.carry = (p) => Object.assign(at, p);
  setActive(true);
  render(<><CombatSystem setDamageNumbers={() => {}} setShockwaves={() => {}} damageId={{ current: 0 }} /><PowersRig looks={{}} /></>);
  run(400);
});
afterEach(() => {
  cleanup();
  for (const e of [...mobsQuery.entities]) ecs.remove(e);
  setActive(false);
  resetArms();
  delete GameMethods.carry;
  vi.useRealTimers();
});

describe('a great spell held', () => {
  it.each([['a panel', () => useGameStore.setState({ showInventory: true }), () => useGameStore.setState({ showInventory: false })],
    ['the pause', () => setActive(false), () => setActive(true)]])('%s opened on it calls it off: nothing is thrown and nothing more is paid', (_name, open, close) => {
    for (const [n, el] of [[STORM, 'storm'], [FROST, 'frost']]) {
      press(n);
      run(500);
      expect(held.el, 'the hold never began').toBe(el);
      const { mana } = S();
      act(open);
      release(n);
      act(close);
      run(500);
      expect([held.el, S().mana, at.z], el).toEqual([null, mana, 0]);
    }
  });

  it('the body is told: the stance it gathers in for as long as it is held, and the throw as it is let go, but none where it is called off', () => {
    const throws = [], gathers = () => GameMethods.powers.gathers();
    GameMethods.castPose = (move) => throws.push(move);
    try {
      for (const [n, el] of [[FROST, 'frost'], [STORM, 'storm'], [VOID, 'void']]) {
        throws.length = 0;
        press(n); run(500);
        expect([gathers(), throws], el).toEqual([el, [el]]);
        release(n);
        expect([gathers(), throws.at(-1)], el).toEqual([null, GREATS[el]]);
        run(600); act(() => useGameStore.setState({ mana: 100 }));
      }
      throws.length = 0;
      press(FIRE); run(500); release(FIRE); // a stream goes out: there is nothing to throw
      expect([gathers(), throws]).toEqual([null, ['fire']]);
      press(STORM); run(500); act(() => setActive(false)); run(50);
      expect([gathers(), throws]).toEqual([null, ['fire', 'storm']]);
      act(() => { setActive(true); useGameStore.setState((s) => ({ ember: 100, runeBook: { ...s.runeBook, heart: 'blade', owned: { ...s.runeBook.owned } } })); });
      run(50);
      act(() => GameMethods.powers.awaken());
      expect(throws.at(-1)).toBe(AWAKENS);
    } finally { delete GameMethods.castPose; }
  });

  it('the key let go in another window: coming back, nothing is held', () => {
    press(FIRE);
    run(500);
    expect(held.el).toBe('fire');
    act(() => setActive(false));
    run(100);
    act(() => setActive(true));
    run(1000);
    expect(held.el).toBeNull();
    press(STORM);
    run(500);
    expect(held.el, 'another element\'s great spell cannot begin').toBe('storm');
    release(STORM);
  });

  it('the monster in the hand is set down, and walks again', () => {
    const e = mob('zombie', 0, -5);
    look(0, 1, -5);
    press(VOID);
    run(700);
    expect(hand.mob).toBe(e);
    act(() => setActive(false));
    run(50);
    release(VOID);
    act(() => setActive(true));
    run(400);
    expect([hand.mob, e.gripped, e.position.y < 0.7]).toEqual([null, false, true]);
    expect(Math.hypot(e.position.x, e.position.z), 'it was thrown').toBeLessThan(7);
  });

  it('a monster that dies in the hand leaves it empty: the next is taken by a new press, and paid for then', () => {
    const e = mob('zombie', 0, -5);
    look(0, 1, -5);
    press(VOID);
    run(600);
    expect(hand.mob, 'SETUP: it took nobody').toBe(e);
    const { mana } = S();
    act(() => ecs.remove(e));
    mob('zombie', 0, -6);
    run(800);
    expect([hand.mob, hand.rock, held.el, S().mana]).toEqual([null, null, null, mana]);
    release(VOID);
  });

  it('the void hand costs mana, and with none it takes nobody', () => {
    const e = mob('zombie', 0, -5);
    look(0, 1, -5);
    press(VOID);
    run(20);
    const { mana } = S();
    run(400);
    expect([hand.mob, S().mana]).toEqual([e, mana - COST.void.great]);
    release(VOID);
    run(600);
    useGameStore.setState({ mana: 0 });
    press(VOID);
    run(800);
    expect([hand.mob, hand.rock, held.el]).toEqual([null, null, null]);
    release(VOID);
    expect(flights).toEqual([]);
  });

  it('a stream that runs out of mana goes out once, and waits for a new press', () => {
    press(FIRE);
    run(400);
    expect([held.el, heard('dragonBreath')]).toEqual(['fire', 1]);
    useGameStore.setState({ mana: 1 });
    for (let i = 0; i < 40; i++) { run(50); act(() => S().restoreMana(0.5)); }
    expect([held.el, heard('dragonBreath')]).toEqual([null, 1]);
    release(FIRE);
    act(() => S().restoreMana(100));
    press(FIRE);
    run(400);
    expect(held.el).toBe('fire');
    release(FIRE);
  });
});

describe('Riser', () => {
  const riser = () => { wear('steel-heavy'); GameMethods.loft = vi.fn(); };
  const inAir = (y) => { at.y = y; feet.grounded = false; };
  afterEach(() => { feet.grounded = true; delete GameMethods.loft; });

  it('on a tower, a deck or a giant\'s back a heavy strikes whoever stands there: only from the air is it the slam', () => {
    riser();
    at.y = 12.95; // the land's index knows nothing of what is under the feet
    const e = mob('zombie', 0, -2);
    e.position.y = 12.5;
    look(0, 12.8, -2);
    swing(true);
    expect(1e4 - e.health).toBeGreaterThan(0);
    run(400);
    inAir(3.95);
    const { health } = e;
    swing(true);
    expect([e.health, GameMethods.loft.mock.lastCall]).toEqual([health, [-26]]);
  });

  it('up there a blow that lands holds the player up, and a blow at nothing does not', () => {
    riser();
    const e = mob('zombie', 0, -2);
    look(0, 1, -2);
    swing(true);
    expect(GameMethods.loft.mock.lastCall, 'the heavy did not take the player up').toEqual([8.4]);
    inAir(3.95);
    run(300);
    GameMethods.loft.mockClear();
    e.position.set(0, 3.5, -2);
    look(0, 3.7, -2);
    swing(false);
    expect(GameMethods.loft.mock.calls).toEqual([[3.1]]);
    e.position.set(0, 3.5, -40);
    GameMethods.loft.mockClear();
    for (let i = 0; i < 5; i++) { swing(false); run(300); }
    expect(GameMethods.loft).not.toHaveBeenCalled();
  });

  it('a greater one leaves them longer in the air, and its slam reaches further and strikes harder', () => {
    riser();
    const does = (n) => {
      useGameStore.setState((s) => ({ runeBook: gain({ ...s.runeBook, worn: {}, owned: {} }, 'steel-heavy', 9, n) }));
      const e = mob('zombie', 0, -2);
      look(0, 1, -2);
      swing(true);
      const hangs = e.liftedUntil - worldNow();
      ecs.remove(e);
      inAir(3.95);
      run(700);
      const near = mob('zombie', 0, -3), far = mob('zombie', 5.9, 0);
      swing(true);
      Object.assign(at, { y: 0.95 }); feet.grounded = true;
      run(100);
      const took = [1e4 - near.health, 1e4 - far.health];
      ecs.remove(near); ecs.remove(far);
      return [hangs, ...took];
    };
    const [one, three] = [does(1), does(3)];
    expect(one[1], 'SETUP: the slam came').toBeGreaterThan(0);
    expect([three[0] > one[0] + 400, three[1] > one[1] * 1.2, one[2], three[2] > 0]).toEqual([true, true, 0, true]);
  });
});

describe('a rune taken off ends what it had under way', () => {
  it('the Riser\'s flight: the player has their whole weight again', () => {
    wear('steel-heavy');
    GameMethods.loft = vi.fn();
    mob('zombie', 0, -2);
    look(0, 1, -2);
    swing(true);
    expect(GameMethods.powers.floats()).toBe(true);
    act(() => useGameStore.setState((s) => ({ runeBook: wearRune(gain(s.runeBook, 'pull-heavy', 9), 'heavy', 'pull-heavy') })));
    expect(GameMethods.powers.floats()).toBe(false);
    delete GameMethods.loft;
  });

  it('Orbit\'s orbs are gone, and Debris\'s stones stay', () => {
    wear('pull-spell', 'pull-kill');
    for (let i = 0; i < 3; i++) { press(FIRE); release(FIRE); run(400); }
    orbs.push({ ...orbs[0], rock: true });
    act(() => useGameStore.setState((s) => ({ runeBook: wearRune(s.runeBook, 'spell', null) })));
    expect(orbs.map((o) => !!o.rock)).toEqual([true]);
  });
});

it('a mission\'s common monsters burn and freeze as any other, its guardian and a night\'s leader do not, and the Ember Rift\'s can be thrown', () => {
  const now = worldNow();
  const takes = (tag) => {
    const e = mob('zombie', 0, -5, tag);
    const out = [];
    lightUp(e, 'fire');
    if (burning(e, now)) out.push('burns');
    e.burnUntil = 0;
    for (let i = 0; i < 2; i++) lightUp(e, 'frost', 'player', 0.6);
    if (iced(e, now)) out.push('freezes');
    e.frozenUntil = 0;
    if (canLift(e)) out.push('lifts');
    ecs.remove(e);
    return out.join();
  };
  expect(takes({})).toBe('burns,freezes,lifts');
  expect(takes({ mission: 'rift' })).toBe('burns,freezes,lifts');
  expect(takes({ mission: 'pup' })).toBe('burns,freezes');
  for (const mighty of [{ mission: 'rift', missionBoss: true }, { mission: 'mirror', keeper: true }, { mission: 'bell', warden: true }, { elite: 'captain' }, { elite: 'bloodlord' }]) expect(takes(mighty), JSON.stringify(mighty)).toBe('');
});

it('the blow that breaks the ice breaks a Shieldbearer and a Plated one with it, though not a spell on the shield', () => {
  const struck = (trait, damage, type = 'physical') => {
    const e = mob('zombie', 0, -5, { trait, health: 200, maxHealth: 200, rotation: 0 }); // it looks at the player
    expect(freezeMob(e, worldNow(), 3500, true)).toBe(true);
    act(() => GameMethods.damageMob(e.id, damage, type, 'player-blade'));
    ecs.remove(e);
    return { left: Math.max(0, e.health), ice: iced(e, worldNow()) };
  };
  const light = playerBlow(S());
  for (const trait of [null, 'plate', 'ward']) for (const k of [1, 2.5]) expect(struck(trait, light * k), `${trait} ${k}`).toEqual({ left: 0, ice: false });
  expect(struck('ward', light * 3, 'fireball')).toEqual({ left: 200, ice: true });
});

describe('what stands in a spell\'s way', () => {
  /** A wall five metres high across the way at z -4. */
  const wall = (z) => Math.floor(z) === -4;
  const land = { getMobGroundLevel: (_x, z) => (wall(z) ? 5 : 0), getMobFloor: (_x, z, feet, clearance, reach) => (!wall(z) ? 0 : feet >= 5 ? 5 : clearance === 0 && reach === 0 ? Infinity : 5) };
  const struckBy = (n, ms, e) => { const { health } = e; useGameStore.setState({ mana: 100 }); press(n); run(ms); release(n); run(1500); return health - e.health; };
  afterEach(() => { delete GameMethods.castWorldRay; delete GameMethods.wallBetween; delete GameMethods.mission; Object.assign(bossCombat, { active: false, hitPoints: [], health: 0 }); });

  it.each(['the land\'s own', 'a house\'s, which is not land'])('a wall, %s: nobody behind it is struck or taken', (which) => {
    const e = mob('zombie', 0, -7);
    look(0, 1, -7);
    for (const [n, el] of [[FIRE, 'fire'], [FROST, 'frost'], [STORM, 'storm'], [VOID, 'void']]) expect(struckBy(n, 100, e), `${el} does not reach it on open ground`).toBeGreaterThan(0);
    run(8000); // what they lit and lifted is over
    e.position.set(0, 0.5, -7);
    GameMethods.castWorldRay = (o, d) => (d.z < 0 && o.z > -3 ? { toi: (o.z + 3) / -d.z } : null);
    if (which.startsWith('the')) useGameStore.setState(land);
    else GameMethods.wallBetween = (a, b) => (a.z > -4 && b.z < -4 ? (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * (a.z + 4)) / (a.z - b.z) : null);
    for (const [n, el] of [[FIRE, 'fire'], [FROST, 'frost'], [STORM, 'storm'], [VOID, 'void']]) for (const ms of [100, 500]) expect([hand.mob, struckBy(n, ms, e)], `${el}, ${ms > HOLD_MS ? 'held' : 'thrown'}`).toEqual([null, 0]);
  });

  it('the dragon: the bolt and the storm step end at it, near or far', () => {
    GameMethods.damageMob = vi.fn();
    for (const z of [-8, -14, -26]) for (const ms of [100, 500]) {
      at.z = 0;
      Object.assign(bossCombat, { active: true, health: 900, hitPoints: [{ x: 0, y: 1.6, z }] });
      look(0, 1.6, z);
      GameMethods.damageMob.mockClear();
      press(STORM);
      run(ms);
      expect(GameMethods.damageMob, `the bolt at ${-z} m`).toHaveBeenCalledTimes(1);
      release(STORM);
      run(400);
      if (ms < HOLD_MS || z === -26) continue;
      expect(GameMethods.damageMob, `the step at ${-z} m`).toHaveBeenCalledTimes(2);
      expect(at.z, 'the step went through it').toBeGreaterThan(z);
    }
  });

  describe('the dragon', () => {
    let took = 0;
    const before = (z) => {
      at.z = 0;
      took = 0;
      Object.assign(bossCombat, { active: true, health: 900, hitPoints: [{ x: 0, y: 2.4, z }, { x: 0, y: 1.8, z: z - 2.6 }, { x: 0, y: 1.5, z: z - 4.6 }] });
      useGameStore.setState({ mana: 100, bossActive: true, bossHealth: 900, damageBoss: (n) => { took += n / playerBlow(S()); } });
      look(0, 1.6, z);
    };
    const quick = (n) => { before(-10); press(n); run(60); release(n); run(2000); return took; };

    it('takes about one blow of every quick spell, and of a seed once a heavy has set it off', () => {
      for (const n of [FIRE, FROST, STORM, VOID]) { const worth = quick(n); expect(worth, `spell ${n}`).toBeGreaterThan(1.1); expect(worth, `spell ${n}`).toBeLessThan(1.6); }
      wear('wild-spell');
      for (const n of [FIRE, FROST]) {
        quick(n);
        act(() => GameMethods.powers.onDragon());
        run(600);
        expect(took, `seed ${n}`).toBeGreaterThan(1.1);
        expect(took, `seed ${n}`).toBeLessThan(1.6);
      }
    });

    it.each(['steel', 'weave', 'pull', 'wild', 'many'])('the great rune of %s answers it as it does a monster', async (family) => {
      const { stepCataclysms } = await import('../../src/arms/cataclysm.ts');
      wear(`${family}-great`);
      before(family === 'pull' ? -4 : -8);
      press(FROST);
      run(500);
      expect(held).toMatchObject({ el: 'frost', own: false });
      took = 0;
      release(FROST);
      for (let t = 0; t < 7000; t += 100) { run(100); stepCataclysms(0.1); }
      expect(took).toBeGreaterThan(1.5);
    });
  });

  it('a mission\'s bell: the greatest spells ring it too, a cataclysm, an idol and the mantle put on', async () => {
    const { stepCataclysms, resetCataclysms } = await import('../../src/arms/cataclysm.ts');
    const rung = vi.fn((p) => Math.hypot(p.x, p.y - 3.4, p.z + 11) < 1.25), blows = () => rung.mock.results.flatMap((r, i) => (r.value ? [rung.mock.calls[i][1]] : []));
    GameMethods.mission = { struckBySpell: rung, waterFace: () => null, clang() {}, aimsPast: () => true };
    const hold = (n) => { useGameStore.setState({ mana: 100 }); press(n); run(600); rung.mockClear(); release(n); run(200); };
    wear('weave-great');
    look(0, 0.7, -40);
    for (const n of [FIRE, FROST, VOID]) {
      hold(n);
      for (let t = 0; t < 3200; t += 50) { run(50, 50); stepCataclysms(0.05); }
      expect(Math.max(...blows()), `cataclysm ${n}, as hard as a heavy`).toBeGreaterThan(2);
      resetCataclysms();
    }
    for (const [rune, z] of [['many-great', -8], ['pull-great', -9.5]]) {
      at.z = z;
      look(0, 0.7, -40);
      wear(rune);
      hold(FROST);
      expect(blows()[0], rune).toBe(1);
      rung.mockClear();
      run(5000);
      expect(blows().every((k) => k < 1), `${rune}: again and again it only touches`).toBe(true);
    }
    at.z = 0;
  });

  it('a mission\'s bell: every spell rings it, each once', () => {
    const rung = vi.fn((p) => Math.hypot(p.x, p.y - 1.6, p.z + 6) < 1.25);
    const times = () => rung.mock.results.filter((r) => r.value).length;
    GameMethods.mission = { struckBySpell: rung, waterFace: () => null, clang() {} };
    look(0, 1.6, -6);
    for (const [n, el] of [[FIRE, 'fire'], [FROST, 'frost'], [STORM, 'storm'], [VOID, 'void']]) {
      rung.mockClear();
      useGameStore.setState({ mana: 100 });
      press(n);
      run(30);
      release(n);
      run(1600);
      expect(times(), el).toBe(1);
    }
    for (const [n, el] of [[FROST, 'the ridge'], [STORM, 'the step']]) {
      at.z = 0;
      useGameStore.setState({ mana: 100 });
      press(n);
      run(1000);
      rung.mockClear();
      release(n);
      run(1000);
      expect(times(), el).toBe(1);
    }
    at.z = 0;
    look(0, 1.6, -6);
    press(FIRE);
    run(400);
    rung.mockClear();
    run(1200);
    release(FIRE);
    expect(times(), 'the stream, a blow now and then').toBeGreaterThan(0);
    expect(times(), 'the stream strikes it at every breath').toBeLessThan(4);
  });

  it('a crust answers a spell as it does a blade, and an ox can be hunted with one', () => {
    const clang = vi.fn();
    GameMethods.mission = { struckBySpell: () => false, waterFace: () => null, clang };
    const e = mob('zombie', 0, -6, { mission: 'mirror', keeper: true, crusted: true });
    look(0, 1, -6);
    for (const [n, el] of [[FIRE, 'fire'], [FROST, 'frost'], [STORM, 'storm']]) {
      clang.mockClear();
      expect(struckBy(n, 30, e), el).toBe(0);
      expect(clang, el).toHaveBeenCalled();
    }
    ecs.remove(e);
    const ox = mob('cow', 0, -6, { passive: true });
    for (const [n, el] of [[FIRE, 'fire'], [FROST, 'frost'], [STORM, 'storm']]) expect(struckBy(n, 30, ox), el).toBeGreaterThan(0);
  });

  it('a tree beside the way of a storm step: it ends short of it, on the ground, and not on its crown', () => {
    const trunk = (x, z) => Math.floor(x) === 0 && Math.floor(z) === -17;
    useGameStore.setState({ getMobGroundLevel: (x, z) => (trunk(x, z) ? 9 : 0), getMobFloor: (x, z, feet, _c, reach) => (!trunk(x, z) ? 0 : feet >= 9 ? 9 : reach === 0 ? Infinity : 9) });
    look(0.5, 1.6, -100);
    press(STORM);
    run(400);
    release(STORM);
    run(400);
    expect(at.z, 'the step never went').toBeLessThan(-10);
    expect(at.y).toBeLessThan(2);
  });
});

it.each([['a fireball', 30], ['the stream', 900]])('%s on a frozen monster leaves water, though flames lick at it, and lightning runs through that to the next', (_name, ms) => {
  const e = mob('zombie', 0, -5), other = mob('zombie', 6, -6);
  look(0, 1, -5);
  for (let i = 0; i < 2; i++) lightUp(e, 'frost');
  expect(iced(e, worldNow()), 'SETUP: it froze').toBe(true);
  press(FIRE); run(ms); release(FIRE);
  run(1500);
  expect([iced(e, worldNow()), burning(e, worldNow()), e.wetUntil > worldNow()]).toEqual([false, false, true]);
  lightUp(other, 'water');
  const { health } = other;
  look(0, 1, -5);
  press(STORM); release(STORM);
  run(600);
  expect(health - other.health).toBeGreaterThan(30);
});

it('the comet\'s dash sets them alight as any fire of the powers does, and the ground behind it', async () => {
  const { startBeastPower, stepBeastPower, resetBeastPower } = await import('../../src/arms/beastPower.ts');
  const { patches } = await import('../../src/powers/stage.ts');
  const e = mob('zombie', 0, -1.5);
  look(0, 1, -5);
  useGameStore.setState({ beastFormActive: true, activeBeastForm: 'fire' });
  startBeastPower('fire', 40, h.camera);
  run(16);
  stepBeastPower(0.016, h.camera);
  expect(burning(e, worldNow())).toBe(true);
  expect(patches.some((p) => p.el === 'fire' && p.by === 'player')).toBe(true);
  resetBeastPower();
});

it('Mantle and Idol are put up before anybody has come, and frost and storm still carry the player where nobody is', () => {
  look(0, 1.6, -40);
  const comes = (rune, n) => { wear(rune); useGameStore.setState({ mana: 100 }); press(n); run(500); const { el, own } = held; release(n); run(500); act(() => GameMethods.powers.releaseAll()); return el && !own; };
  for (const rune of ['pull-great', 'many-great']) expect([FIRE, FROST, STORM, VOID].map((n) => comes(rune, n)), rune).toEqual([true, false, false, true]);
  expect(comes('wild-great', FIRE), 'a herd wants somebody to run at').toBe(false);
});

it('a giant\'s blow is a blow to a mission\'s own things too: the Toll and the guards hear its heavy, and a bell its long arm', () => {
  const swung = vi.fn(() => false), rung = vi.fn((p) => Math.hypot(p.x, p.y - 3, p.z + 7) < 1.25);
  GameMethods.mission = { swing: swung, struckBySpell: rung, waterFace: () => null, clang() {} };
  act(() => useGameStore.setState((s) => ({ ember: 100, runeBook: { ...s.runeBook, won: ['giant'], heart: 'giant' } })));
  act(() => GameMethods.powers.awaken());
  run(1200);
  look(0, 1.6, -7);
  for (const heavy of [false, true]) {
    swung.mockClear(); rung.mockClear();
    swing(heavy);
    expect(swung.mock.calls.map((c) => c[2])).toEqual([heavy]);
    expect(rung.mock.results.filter((r) => r.value)).toHaveLength(1);
  }
  act(() => GameMethods.powers.rest());
  delete GameMethods.mission;
});

it('a thrown axe is a heavy like any other: its rune answers, what it meets breaks and feeds mana, with another swing begun before it is back', () => {
  wear('pull-heavy');
  useGameStore.setState((s) => ({ mana: 20, equipment: { ...s.equipment, weapon: 'Wood Axe' } }));
  const e = mob('zombie', 0, -7);
  look(0, 1, -7);
  lightUp(e, 'fire');
  swing(true);
  run(100);
  swing(false);
  run(1500);
  expect(holes).toHaveLength(1);
  expect(S().mana, 'what a break feeds').toBe(20 + MANA.burst);
});

it('the Journal\'s two feats of magic can be earned: a monster taken with the hand of void, and one that burns broken by a heavy', () => {
  const verbs = [];
  const off = on(EVENTS.verbUsed, (verb) => verbs.push(verb));
  mob('zombie', 0, -5);
  look(0, 1, -5);
  press(VOID);
  run(700);
  release(VOID);
  expect(verbs).toEqual(['grab']);
  run(8000);
  for (const e of [...mobsQuery.entities]) ecs.remove(e);
  lightUp(mob('zombie', 0, -1.8), 'fire', 'player');
  look(0, 1, -5);
  swing(true);
  expect(verbs).toEqual(['grab', 'break']);
  off();
});

it('a reward worth several levels teaches everything they bring, and a save opened at a high level teaches nothing again', () => {
  const said = () => S().addNotification.mock.calls.map(([key]) => key);
  act(() => useGameStore.setState({ level: 1 }));
  act(() => { useGameStore.setState({ level: 4 }); emit(EVENTS.levelUp, 4); useGameStore.setState({ binds: 2 }); });
  expect(said()).toEqual(['notice.element.frost', 'notice.element.storm', 'notice.bind']);
  act(() => { useGameStore.setState((s) => ({ level: 20, binds: 4, worldLoadedAt: s.worldLoadedAt + 1 })); emit(EVENTS.levelUp, 20); });
  expect(said()).toHaveLength(3);
});

it('a spell that wounds counts once for the quests, however many it wounds, and one that meets nobody does not', () => {
  const onSpellHit = vi.fn();
  useGameStore.setState({ onSpellHit });
  for (const el of [FIRE, FROST, STORM, VOID]) {
    const them = [mob('zombie', 0, -5), mob('zombie', 0.4, -5.6)];
    look(0, 1, -5);
    useGameStore.setState({ mana: 100 });
    onSpellHit.mockClear();
    GameMethods.powers.press(el);
    run(40);
    GameMethods.powers.release(el);
    run(2500);
    expect([el, onSpellHit.mock.calls.length]).toEqual([el, 1]);
    for (const e of them) ecs.remove(e);
    onSpellHit.mockClear();
    look(0, 40, -5);
    GameMethods.powers.press(el);
    run(40);
    GameMethods.powers.release(el);
    run(1500);
    expect([el, onSpellHit.mock.calls.length]).toEqual([el, 0]);
  }
});

it('a quick spell takes what the gear page says of it', () => {
  look(0, 1, -5);
  for (const [n, el] of [[STORM, 'storm'], [FROST, 'frost'], [FIRE, 'fire']]) {
    const e = mob('zombie', 0, -5);
    press(n);
    release(n);
    run(300);
    expect(1e4 - e.health, el).toBe(Math.round(playerBlow(S()) * QUICK_SHARE[el]));
    ecs.remove(e);
    run(400);
  }
});

it('a player who falls with their Heart awake fills the fire again as soon as they rise', () => {
  act(() => useGameStore.setState((s) => ({ ember: 100, runeBook: { ...s.runeBook, won: ['prism'], heart: 'prism' } })));
  const burn = (el = 'fire') => { const e = mob('zombie', 0, -4); lightUp(e, el); const { ember } = S(); act(() => breakIt(e, { x: 0, z: -1 })); return S().ember - ember; };
  act(() => GameMethods.powers.awaken());
  run(500);
  expect(burn(), 'an awakened Heart pays for itself').toBe(0);
  act(() => useGameStore.setState({ isAlive: false }));
  run(1000);
  act(() => useGameStore.setState({ isAlive: true }));
  run(100);
  expect(burn('storm')).toBeGreaterThan(0);
});

it('a fire that is full again while a Heart is awake keeps it awake, and Ember Fang does so for every Heart', () => {
  const lasts = (heart, again, relic = null) => {
    act(() => useGameStore.setState((s) => ({ ember: 100, equipment: { ...s.equipment, relic }, runeBook: { ...s.runeBook, won: [heart], heart } })));
    act(() => GameMethods.powers.awaken());
    expect(GameMethods.powers.left(), 'the fire has all of its time yet').toBe(1);
    if (again) { run(1000); act(() => { useGameStore.setState({ ember: 100 }); GameMethods.powers.awaken(); }); expect(S().ember).toBe(0); }
    const from = awake.until;
    act(() => GameMethods.powers.rest());
    const ms = from - awake.from;
    run(100);
    expect(GameMethods.powers.left()).toBeNull();
    return ms;
  };
  for (const [heart, ms] of [['prism', 15000], ['giant', 20000]]) expect([lasts(heart), lasts(heart, true), lasts(heart, false, 'Ember Fang')], heart).toEqual([ms, 2 * ms, ms + 4000]);
});

it('another Heart put on in the middle of a flight leaves the dragon its body until the flight is over', () => {
  const heart = (h) => act(() => useGameStore.setState((s) => ({ ember: 100, runeBook: { ...s.runeBook, won: ['dragon'], heart: h } })));
  const body = () => !!screen.queryByTestId('dragon-body');
  heart('dragon');
  act(() => GameMethods.powers.awaken());
  run(1000);
  heart('beast');
  run(500);
  expect([GameMethods.powers.body(), body()]).toEqual(['dragon', true]);
  act(() => GameMethods.powers.rest());
  run(2000);
  act(() => useGameStore.setState({ mana: 50 })); // any change of the store: in play there is one every few frames
  expect([GameMethods.powers.body(), body()]).toEqual([null, false]);
});

it.each([['wild-heavy', () => { swing(true); }], ['steel-heavy', () => { at.y = 3.95; feet.grounded = false; swing(true); at.y = 0.95; feet.grounded = true; }]])('Seed: what the leap or the slam of %s breaks sets off every seed there is, though the blow fells it', (heavy, strike) => {
  GameMethods.loft = vi.fn();
  wear('wild-spell', heavy);
  const z = heavy === 'wild-heavy' ? -8 : -3, e = mob('zombie', 0, z), far = mob('zombie', 12, z);
  plant(far, 'frost', 1);
  lightUp(e, 'fire');
  look(0, 0.9, z);
  e.health = 1.2 * playerBlow(S());
  act(strike);
  run(900);
  expect(e.dyingUntil, 'SETUP: it was struck').toBeGreaterThan(0);
  expect([seeds.size, iced(far, worldNow())]).toEqual([0, true]);
  delete GameMethods.loft;
});

it.each([['Orbit', 'pull-spell', 'wild'], ['Orbit', 'pull-spell', 'giant'], ['Sheathe', 'steel-spell', 'wild'], ['Sheathe', 'steel-spell', 'giant']])('%s: the spell that waits (%s) goes with a heavy that %s takes for its own', (_name, rune, taker) => {
  wear(rune, 'wild-heavy');
  mob('zombie', 0, -8);
  look(0, 0.9, -8);
  press(FIRE); release(FIRE);
  run(500);
  expect(flights, 'SETUP: it waits').toEqual([]);
  if (taker === 'giant') Object.assign(awake, { heart: 'giant', from: worldNow(), until: worldNow() + 5000 });
  swing(true);
  run(80);
  expect(flights.map((f) => f.kind)).toEqual(['ball']);
  run(800);
  expect(at.z < -4, 'only one of them has it, and who leaps has leapt').toBe(taker === 'wild');
});

it('a kill that a friend made alone is paid here too, and sets off no rune for a kill', () => {
  wear('pull-kill');
  const near = mob('zombie', 0, -20, { remote: true }), own = mob('zombie', 0, -3, { health: 1 });
  act(() => GameMethods.killMob(near, 'player')); // what net/mobSync.ts makes of a friend's kill within 40 m
  expect(orbs).toHaveLength(0);
  act(() => { GameMethods.damageMob(own.id, 5, 'physical', 'player'); });
  expect(orbs).toHaveLength(1);
});

describe('what a rune throws is of the element it was made of', () => {
  it('Orbit: lightning that circled is lightning still when the heavy sends it, and lays no fire', () => {
    wear('pull-spell');
    press(STORM); release(STORM);
    run(400);
    const e = mob('zombie', 0, -9);
    swing(true);
    run(1400);
    expect(e.health, 'SETUP: it reached them').toBeLessThan(1e4);
    expect([charged(e, worldNow()), burning(e, worldNow()), patches.map((p) => p.el)]).toEqual([true, false, []]);
  });

  it('Bearers: the blades a parry sends carry what the sword holds, and ice only when it is ice', () => {
    wear('many-guard');
    const meet = (el) => {
      const e = mob('zombie', 0, -6);
      act(() => { lightBlade(el); GameMethods.powers.parried(e); });
      run(700);
      const now = worldNow(), holds = [burning(e, now) && 'fire', charged(e, now) && 'storm', hanging(e, now) && 'void', (iced(e, now) || e.spellSlowUntil > now) && 'frost'].filter(Boolean);
      expect(e.health, 'SETUP: they reached them').toBeLessThan(1e4);
      ecs.remove(e);
      return holds;
    };
    look(0, 0.9, -6);
    expect(['fire', 'storm', 'void', 'frost'].map(meet)).toEqual([['fire'], ['storm'], ['void'], ['frost']]);
  });
});
