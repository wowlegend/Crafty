import { afterEach, describe, expect, it } from 'vitest';
import { checkName, NAME_IDEAS } from './names.js';
import { GROW_WINS, livePup, newPup, stageOf } from './pup.js';
import { MOUNTS, dismount, mount, rideEye, rideNow, stepRide } from './ride.js';

const rot = (s) => s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });

describe('a name for the pup', () => {
  it('takes the names people give, and the ones a blunt search would refuse', () => {
    for (const n of ['Rex', 'Cassie', 'Dickens', 'Assam', 'Shitake', 'Bass', 'Cassandra', 'Hello', 'Titan', 'Classy', 'Grape', 'Skipper', 'Peacock', 'Hancock', 'Essex', 'Hellen', 'Scoop', 'Mr Whiskers', 'Jean-Luc', "D'Artagnan", 'Zoë', 'Łukasz', 'Kiki', 'Bobo',
      'Max 2', 'Coco', 'Poppy', 'Pippin', 'Nico', 'Snigger', '小草', '草莓', '阿黄', '旺财', '大宝', '妈妈的宝', '马克', '雪球', '黑鸡蛋', 'ポチ', '몽이', 'Barsik', 'Шарик',
      'Shitou', 'Xiaoshitou', 'Fuku', 'Fukuda', 'Fukushima', 'Kinoshita', 'Ashitaka', 'Ishita', 'Harshit', 'Shital', 'Nazir', 'Nazia', 'Ignazio', 'Swanky', 'Push It', 'Rabbit Chow', 'Phuket', 'Pussycat', 'Kunta', '尼玛扎西', '扎西尼玛', '你妈妈', '滚滚', '大便当', '曹操', '小A', ...NAME_IDEAS.en, ...NAME_IDEAS['zh-CN']]) {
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
