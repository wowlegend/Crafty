import { afterEach, describe, expect, it } from 'vitest';
import { checkName, NAME_IDEAS } from './names.ts';
import { GROW_WINS, livePup, newPup, stageOf } from './pup.ts';
import { MOUNTS } from './mounts.ts';
import { dismount, mount, rideEye, rideNow, rideSight, riding, stepRide } from './ride.ts';
import { pet, petOffer, resetPet, stepPet, touchPet } from './petBrain.ts';
import { form } from '../powers/form.ts';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { deckPet } from './petAboard.ts';
import { aboard, walkDeck } from '../ship/deck.ts';
import { DECK } from '../ship/shipShape.ts';
import { fightLook } from '../fight/fightView.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { clearPlayerPoint, setPlayerPoint } from '../game/playerPoint.js';
import { floorInColumn } from '../game/mobFloor.js';
import { tickWorldClock } from '../game/worldClock.js';

const rot = (s) => s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });

describe('a name for the pup', () => {
  it('takes the names people give, and the ones a blunt search would refuse', () => {
    for (const n of ['Rex', 'Cassie', 'Dickens', 'Assam', 'Shitake', 'Bass', 'Cassandra', 'Hello', 'Titan', 'Classy', 'Grape', 'Skipper', 'Peacock', 'Hancock', 'Essex', 'Hellen', 'Scoop', 'Mr Whiskers', 'Jean-Luc', "D'Artagnan", 'Zoë', 'Łukasz', 'Kiki', 'Bobo',
      'Max 2', 'Coco', 'Poppy', 'Pippin', 'Nico', 'Snigger', '小草', '草莓', '阿黄', '旺财', '大宝', '妈妈的宝', '马克', '雪球', '黑鸡蛋', 'ポチ', '몽이', 'Barsik', 'Шарик',
      'Shitou', 'Xiaoshitou', 'Fuku', 'Fukuda', 'Fukushima', 'Kinoshita', 'Ashitaka', 'Ishita', 'Harshit', 'Shital', 'Nazir', 'Nazia', 'Ignazio', 'Swanky', 'Push It', 'Rabbit Chow', 'Phuket', 'Pussycat', 'Kunta', '尼玛扎西', '扎西尼玛', '你妈妈', '滚滚', '大便当', '曹操', '袅袅', '小袅', '小A', ...NAME_IDEAS.en, ...NAME_IDEAS['zh-CN']]) {
      expect(checkName(n), n).toEqual({ ok: true, name: n });
    }
  });

  it('refuses unkind and rude ones however they are dressed up', () => {
    const rude = ['shpx', 'SHPX', 's h p x', 's.h.p.x', 'shhhpx', 'fuvg', 'fu1g', '$uvg', 'o1gpu', 'avttre', 'nff', 'n f f', 'qvpx', 'Zl Qvpx', 'frk', 'uvgyre', 'anmv', 'cbea', 'c0ea', 'ovt gvgf', 'nffubyr', 'encr', 'Xvyy', 'shpxf'].map(rot);
    const more = ['qvpxurnq', 'ohggubyr', 'wvmm', 'oybjwbo', 'crqb', 'gjng', 'avtn', 'sipx', 'xlf', 'fuvggl', 'ohyyfuvg', 'fuvgurnq', 'jnaxre', 'sh px', 's hpx', 'pnbavzn', 'funov'].map(rot);
    for (const n of [...rude, ...more, 'fuсk', 'ƒuck', '牛逼', '傻叉', '我操', '卧槽', '鸡鸡', '龟头', '白痴', '尼玛', 'fück', '傻逼', '傻 逼', '煞笔', '操你', '草泥马', '你媽', '他妈', '王八', '去死', 'SB', 'nmsl', '屌丝', '贱-人', '強姦']) {
      expect(checkName(n), n).toEqual({ ok: false, why: 'kind' });
    }
  });

  it('says what is wrong with the rest', () => {
    expect(checkName('   ').why).toBe('empty');
    expect(checkName('Bartholomew the Third').why).toBe('long');
    expect(checkName('5551234').why).toBe('letters');
    expect(checkName('a.com/x').why).toBe('letters');
    expect(checkName('<b>').why).toBe('letters');
    for (const n of ['ꜰᴜᴄᴋ', 'fսck', 'Rexж', 'fu\u3164ck']) expect(checkName(n).ok, n).toBe(false);
    expect(checkName('  Mister   Fox ')).toEqual({ ok: true, name: 'Mister Fox' });
  });
});

describe('growing up', () => {
  it('grows by fighting beside its player, and the story never waits for that', () => {
    const p = newPup();
    expect(stageOf(p)).toBe(1);
    expect(stageOf({ ...p, wins: GROW_WINS[2] })).toBe(2);
    expect(stageOf({ ...p, wins: 999 }), 'the last growth waits for the tower').toBe(2);
    expect(stageOf(p, { tower: { done: true } })).toBe(2);
    expect(stageOf({ ...p, wins: GROW_WINS[3] }, { tower: { done: true } })).toBe(3);
    expect(stageOf(p, { maps: { island: true } })).toBe(3);
    expect(stageOf({ ...p, stage: 3 }), 'it never shrinks').toBe(3);
  });
  it('a save of any shape reads as a pup or as none', () => {
    expect(livePup(null)).toBe(null);
    expect(livePup([])).toBe(null);
    expect(livePup({ stage: 'constructor' }).stage).toBe(1);
    expect(livePup({ name: 7, stage: 9, wins: -2 })).toEqual({ name: null, stage: 1, wins: 0 });
    expect(livePup({ name: 'Rex', stage: 2, wins: 5 })).toEqual({ name: 'Rex', stage: 2, wins: 5 });
  });
});

describe('riding', () => {
  afterEach(dismount);
  it('the rider ducks under a low roof', () => {
    mount('mother', 0);
    for (let i = 0; i < 120; i++) rideEye(1 / 60);
    expect(rideNow().eye).toBeCloseTo(MOUNTS.mother.eye, 1);
    expect(rideEye(1 / 60, 0.4)).toBeLessThanOrEqual(0.4);
  });
  const run = (input, yaw, s, hz = 60) => { let v; for (let i = 0; i < s * hz; i++) v = stepRide(input, yaw, 1 / hz); return v; };
  it('gathers to a gallop where the rider looks, the same at 60 and 120 frames a second, and stops', () => {
    const ends = [60, 120].map((hz) => { mount('mother', 0); return { ...run({ moveF: true }, 0, 3, hz) }; });
    expect(ends[0].z).toBeCloseTo(-MOUNTS.mother.top, 3);
    expect(ends[1].z).toBeCloseTo(ends[0].z, 3);
    run({}, 0, 3);
    expect(rideNow().speed).toBe(0);
  });
  it('stops on the ground there is when it outruns the land, and backs off or turns away from the edge', () => {
    const EDGE = -60; // no ground past this
    mount('mother', 0);
    let z = 0;
    const go = (input, yaw, s) => {
      for (let i = 0; i < s * 60; i++) {
        const { heading } = rideNow(), at = z - Math.cos(heading) * rideSight();
        z += stepRide(input, yaw, 1 / 60, at > EDGE).z / 60;
        expect(z).toBeGreaterThan(EDGE);
      }
    };
    go({ moveF: true }, 0, 6);
    expect(z, 'as near as it dares').toBeLessThan(EDGE + 6);
    expect(rideNow().speed).toBeCloseTo(0, 1);
    go({ moveB: true }, 0, 1);
    expect(z).toBeGreaterThan(EDGE + 5);
    go({ moveF: true }, Math.PI, 3);
    expect(z).toBeGreaterThan(-20);
  });
  it('comes round to a look behind it, slower at a gallop than at a stand', () => {
    const time = (speed) => { mount('pup', 0); rideNow().speed = speed; let t = 0; while (Math.cos(rideNow().heading - 2) < 0.99 && t < 5) { stepRide({ moveF: true }, 2, 1 / 60); t += 1 / 60; } return t; };
    expect(time(0)).toBeLessThan(time(MOUNTS.pup.top));
    expect(time(MOUNTS.pup.top)).toBeLessThan(1.3);
  });
  it('lifts the eye into the saddle and lets it down again', () => {
    mount('mother', 0);
    for (let i = 0; i < 90; i++) rideEye(1 / 60);
    expect(rideNow().eye).toBeCloseTo(MOUNTS.mother.eye, 2);
    dismount();
    for (let i = 0; i < 120; i++) rideEye(1 / 60);
    expect(rideNow().eye).toBe(0);
  });
});

it('full-grown it carries a person, and neither a beast nor a giant nor a dragon, who can still pat it', () => {
  const was = useGameStore.getState(), at = { x: 0, y: 1.6, z: 0 };
  setPlayerPoint(at);
  Object.assign(pet, { placed: true, x: 1, y: 0, z: 0 });
  useGameStore.setState({ pup: { ...newPup(), stage: 3, name: 'Rex' }, gameCamera: null });
  const pressed = () => { const line = petOffer(); touchPet(); const on = riding(); dismount(); pet.placed = true; return [line, on]; };
  expect(pressed()).toEqual(['act.climb', 'pup']);
  form.tall = 5.6;
  expect(pressed()).toEqual(['act.pat', null]);
  form.tall = 1; form.dragon = 1;
  expect(pressed()).toEqual(['act.pat', null]);
  form.dragon = 0;
  useGameStore.setState({ pup: was.pup, gameCamera: was.gameCamera });
  clearPlayerPoint(); resetPet();
});

describe('keeping up with its player', () => {
  let ms = 1000;
  /** The land's column at a place, its faces from the sky down. */
  let column = () => [20];
  /** `s` seconds with the player's feet at each `at(t)`, and the most it ever stood over the ground under it. */
  const live = (s, at) => {
    let over = 0;
    for (let i = 0; i < s * 60; i++) {
      const p = at(i / 60);
      setPlayerPoint({ x: p.x, y: p.y + 0.9, z: p.z });
      tickWorldClock(ms += 1000 / 60);
      stepPet(1 / 60);
      if (i) over = Math.max(over, pet.y - floorInColumn(column(pet.x, pet.z), pet.y));
    }
    return over;
  };
  const start = (over = {}) => {
    useGameStore.setState({
      pup: newPup(), isAlive: true, gameStarted: false, gameCamera: null, getMobFloor: (x, z, feet) => floorInColumn(column(x, z), feet), getMobGroundLevel: (x, z) => column(x, z)[0], ...over,
    });
    resetPet();
  };
  afterEach(() => { column = () => [20]; resetPet(); clearPlayerPoint(); useGameStore.setState({ pup: null, isAlive: true, getMobFloor: null, getMobGroundLevel: null }); });

  it('runs along the ground under a player who flies high over it, and never hangs in the air by them', () => {
    start();
    live(1, () => ({ x: 0, y: 20, z: 0 }));
    const over = live(8, (t) => ({ x: 12 * t, y: 20 + Math.min(45, t * 20), z: 0 }));
    expect(over).toBeLessThan(1);
    expect(Math.hypot(pet.x - 96, pet.z)).toBeLessThan(45);
  });

  it('comes down after a player who dropped to a floor under the ground it stands on', () => {
    column = (x, z) => (Math.hypot(x, z) < 12 ? [20, 8, 2] : [20]);
    start();
    live(1, () => ({ x: -4, y: 20, z: 0 }));
    expect(pet.y).toBeCloseTo(20, 1);
    live(5, () => ({ x: 4, y: 2, z: 0 }));
    expect(pet.y).toBeCloseTo(2, 1);
    expect(Math.hypot(pet.x - 4, pet.z)).toBeLessThan(8);
  });

  it('sails with its player: on her planks beside them, up her steps after them, at its post while they steer, and by them again ashore', () => {
    column = () => [10];
    for (const stage of [1, 2, 3]) {
      start({ pup: { ...newPup(), stage } });
      live(1, () => ({ x: 0, y: 10, z: 0 }));
      // She goes east at twelve metres a second and turns as she goes.
      let t0 = 0, at = { x: 0, y: DECK.waist, z: 1 }, steers = false;
      const hull = { x: 0, y: 25, z: 0, yaw: 0 };
      const ship = {
        aboard: () => true, steering: () => steers, walkDeck, hull: () => hull, turn: new Quaternion(), deckPlace: () => ({ ...at, yaw: 0 }),
        onShip: (p, out) => out.set(p.x, p.y, p.z).applyAxisAngle(new Vector3(0, 1, 0), hull.yaw).add(new Vector3(hull.x, hull.y, hull.z)),
      };
      GameMethods.ship = ship;
      let most = 0;
      const sail = (s) => { live(s, (t) => {
        hull.x = 12 * (t0 + t); hull.yaw = 0.4 * (t0 + t);
        most = Math.max(most, deckPet.on ? deckPet.mps : 0);
        if (deckPet.on) expect(aboard(deckPet, 0.3), JSON.stringify(deckPet)).toBe(true);
        return { x: hull.x, y: 30, z: 0 };
      }); t0 += s; };
      try {
        sail(1);
        expect(pet.placed).toBe(true);
        expect(Math.hypot(deckPet.x - at.x, deckPet.z - at.z)).toBeLessThan(4.2);
        const { x, z } = ship.onShip(deckPet, new Vector3());
        expect(Math.hypot(pet.x - x, pet.z - z)).toBeLessThan(0.3);
        expect(petOffer(), 'no riding on deck').not.toBe('act.climb');
        at = { x: 0.6, y: DECK.quarter, z: 6.4 }; // up aft
        sail(9);
        expect(deckPet.y).toBeCloseTo(DECK.quarter, 1);
        steers = true;
        sail(9);
        expect(deckPet.y).toBeCloseTo(stage === 3 ? DECK.fore : DECK.quarter, 1);
        expect(deckPet.mps, 'it stands, though she sails').toBeLessThan(0.1);
        steers = false;
        at = { x: -1, y: DECK.waist, z: -2 };
        sail(9);
        expect(Math.hypot(deckPet.x - at.x, deckPet.z - at.z)).toBeLessThan(4.2);
        expect(most).toBeLessThan(4);
      } finally { delete GameMethods.ship; }
      live(1, () => ({ x: 24, y: 10, z: 0 }));
      expect(pet.placed && Math.hypot(pet.x - 24, pet.z)).toBeLessThan(5);
      expect(pet.y).toBeCloseTo(10, 1);
    }
  });

  it('full-grown, it runs and halts at the side of a player seen from behind, out of the picture\'s own eye', () => {
    fightLook.out = 1;
    try {
      const gameCamera = new PerspectiveCamera();
      gameCamera.rotation.set(0, Math.PI / 2, 0, 'YXZ'); // they look, and run, along -x
      start({ pup: { ...newPup(), stage: 3 }, gameCamera });
      live(1, () => ({ x: 0, y: 20, z: 0 }));
      const beside = []; // how far off the line behind them, once it has caught up
      live(4, (t) => { if (t > 2) beside.push(Math.abs(pet.z)); return { x: -9 * t, y: 20, z: 0 }; });
      live(3, () => { beside.push(Math.abs(pet.z)); return { x: -36, y: 20, z: 0 }; });
      expect(Math.min(...beside)).toBeGreaterThan(1.6);
      expect(Math.hypot(pet.x + 36, pet.z)).toBeLessThan(3.5);
    } finally { fightLook.out = 0; }
  });

  it('a grown one is in reach of whoever has just opened the page and turns round for it, though the land came late', () => {
    fightLook.out = 1;
    try {
      for (const [x, z] of [[131.5, 83.5], [131.513, 83.477], [-40.07, 12.31], [3.33, -7.77]]) {
        const gameCamera = new PerspectiveCamera(), seen = [], look = (yaw) => { gameCamera.rotation.set(-0.2, yaw, 0, 'YXZ'); gameCamera.updateMatrixWorld(true); };
        let land = () => null;
        start({ pup: { ...newPup(), stage: 3, name: 'Rex' }, gameCamera, getMobFloor: (...at) => land(...at) });
        look(0);
        setPlayerPoint({ x, y: 20.9, z });
        for (let i = 0; i < 20; i++) { if (i === 10) land = () => 20; stepPet(0); } // the title: the land comes, and no time goes by
        for (let i = 0; i < 26; i++) { look(i * 0.25); live(0.2, () => ({ x, y: 20, z })); seen.push(petOffer()); }
        expect(seen, `at ${x}, ${z} it is ${Math.hypot(pet.x - x, pet.z - z)} m off`).toContain('act.climb');
        expect(Math.hypot(pet.x - x, pet.z - z), 'it stands in its player').toBeGreaterThan(1);
        resetPet();
      }
    } finally { fightLook.out = 0; }
  });

  it('a rider who dies is out of the saddle whether or not the mount was ever drawn', () => {
    start();
    mount('pup', 0);
    useGameStore.setState({ isAlive: false });
    stepPet(1 / 60);
    expect(riding()).toBe(null);
  });
});
