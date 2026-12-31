import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import first from './fightManifest.json';
import later from './fightManifestLater.json';
import { materialOf, sizeOf } from './bodies.ts';
import { createHearFight, loadGrains } from './fightAudio.ts';
import { createFightMixer } from './fightMixer.ts';
import { contactSound, HOLD_MS, swingSound } from './fightSound.ts';

const VOICES = { ...first.voices, ...later.voices };

/** A context that keeps what was started and what each gain was told, on a clock the test turns. */
function bench() {
  const started = [], gains = [], rooms = [];
  const param = (value = 0) => ({ value, told: [], cancelScheduledValues() {}, setTargetAtTime(v, t) { this.told.push(['to', v, t]); } });
  const node = () => ({ connect() {}, disconnect() {} });
  const ctx = {
    currentTime: 0, sampleRate: 1000,
    createConvolver: () => { rooms.push(1); return { ...node(), buffer: null }; },
    createBuffer: (_channels, length) => { const wave = new Float32Array(length); return { getChannelData: () => wave }; },
    createGain: () => { const g = { ...node(), gain: param(1) }; gains.push(g.gain); return g; },
    createWaveShaper: () => ({ ...node() }),
    createBiquadFilter: () => ({ ...node(), type: '', frequency: param() }),
    createPanner: () => ({ ...node(), positionX: param(), positionY: param(), positionZ: param() }),
    createBufferSource() {
      const s = { ...node(), buffer: null, playbackRate: param(1), stops: [], start(at) { started.push({ buffer: s.buffer, at, rate: s.playbackRate.value, stops: s.stops }); }, stop(t) { s.stops.push(t); } };
      return s;
    },
  };
  const grains = Object.fromEntries(Object.entries(VOICES).map(([grain, takes]) => [grain, { takes: takes.map((_, take) => ({ grain, take })) }]));
  const music = param(1), world = param(1);
  const mixer = createFightMixer({ ctx, out: node(), music, world, grains }, { ear: () => [0, 0, 0] });
  return { ctx, mixer, started, gains, rooms, music, world, hear: createHearFight(mixer, ctx) };
}

describe('the sound of a fight', () => {
  it('has the two files their manifests describe: every take is an Ogg file and they fill them, and no grain is in both', () => {
    for (const [name, { voices }] of [['fight', first], ['fightLater', later]]) {
      const bank = readFileSync(new URL(`./${name}.bin`, import.meta.url));
      let end = 0;
      for (const [at, length] of Object.values(voices).flat()) {
        expect(at).toBe(end);
        expect(bank.toString('latin1', at, at + 4)).toBe('OggS');
        end = at + length;
      }
      expect(end).toBe(bank.length);
    }
    expect(Object.keys(first.voices).filter((name) => name in later.voices)).toEqual([]);
    expect(first.bytes, 'before a first blow a megabyte loses players').toBeLessThan(850_000);
  });

  it('gives a harder blow more low end, a lower pitch and a deeper dip, on every material', () => {
    for (const m of ['flesh', 'hide', 'bone', 'bark', 'chitin', 'stone', 'metal', 'ember', 'ice', 'spirit']) {
      const of = (force) => {
        const s = contactSound({ kind: 'edge', force }, m, 'hit');
        return { low: s.layers.find((l) => l.grain === 'low')?.db ?? -99, pitch: s.layers[0].rate, dip: s.dip?.music ?? 0 };
      };
      for (const f of [1, 2, 3, 4]) {
        const a = of(f), b = of(f + 1);
        expect([m, f, b.low > a.low, b.pitch < a.pitch, b.dip <= a.dip]).toEqual([m, f, true, true, true]);
      }
    }
  });

  it('never plays a take twice running', () => {
    const { ctx, hear, started } = bench();
    for (let i = 0; i < 40; i++) { ctx.currentTime += 1; hear.contact({ kind: 'edge', force: 3 }, 'hide', 'hit', [0, 0, -2]); }
    const last = {};
    for (const { buffer } of started) {
      expect(buffer.take).not.toBe(last[buffer.grain]);
      last[buffer.grain] = buffer.take;
    }
  });

  it('starts nothing while a call holds the sound, or every blow of it would land at once when the call ends', () => {
    const { ctx, hear, started } = bench();
    ctx.state = 'interrupted';
    for (let i = 0; i < 5; i++) { hear.swing('sword', 'light'); hear.strikes('zombie', [0, 1, -2]); hear.hurt(3); }
    expect(started).toEqual([]);
    ctx.state = 'running';
    hear.hurt(3);
    expect(started.length).toBeGreaterThan(0);
  });

  it('stops the air of a swing on the body it meets, and lets a miss blow through', () => {
    const { ctx, hear, started } = bench();
    hear.swing('great', 'light');
    const air = started.slice();
    ctx.currentTime = 0.16;
    expect(air.flatMap((s) => s.stops)).toEqual([]);
    hear.strikes('zombie', [0, 1, -2]);
    expect(air.every((s) => s.stops.length === 1)).toBe(true);
  });

  it('leaves a breath of quiet before the edge lands, and gives the air back when it met nobody', () => {
    const { hear, gains } = bench();
    const before = gains.length;
    hear.swing('axe', 'light', null, 80);
    const [down, up] = gains[before].told;
    expect(down[1]).toBeLessThan(0.1);
    expect(down[2]).toBeLessThan(0.08);
    expect(up[1]).toBe(1);
    expect(up[2]).toBeGreaterThan(0.08);
  });

  it('has weight a phone can play: a knock in every blow, harder with the force', () => {
    const knock = (force) => contactSound({ kind: 'edge', force }, 'hide', 'hit').layers.filter((l) => l.grain.startsWith('knock')).map((l) => l.db)[0];
    expect([1, 2, 3, 4, 5].map(knock).every((db, i, all) => db !== undefined && (i === 0 || db >= all[i - 1]))).toBe(true);
  });

  it('brings the music and the world back after a dip, and a light blow inside a heavy one does not lift it early', () => {
    const { ctx, hear, music, world } = bench();
    hear.contact({ kind: 'blunt', force: 5 }, 'stone', 'hit', [0, 0, -2]);
    const [, back] = music.told;
    expect(music.told[0][1]).toBeLessThan(0.4);
    expect(back[1]).toBe(1);
    ctx.currentTime = 0.1;
    hear.contact({ kind: 'edge', force: 3 }, 'hide', 'hit', [0, 0, -2]);
    expect(music.told).toHaveLength(2);
    expect(world.told.at(-1)[1]).toBe(1);
  });

  it('plays one low end for one swing through many', () => {
    const { ctx, hear, started } = bench();
    for (let i = 0; i < 5; i++) { ctx.currentTime += 0.005; hear.contact({ kind: 'edge', force: 3 }, 'hide', 'hit', [i, 0, -2]); }
    expect(started.filter((s) => s.buffer.grain === 'low')).toHaveLength(1);
    expect(started.filter((s) => s.buffer.grain === 'crack:edge')).toHaveLength(4);
  });

  it('keeps a long fight clear: light blows make smaller holes as it goes on, a heavy one still empties the room, a breath resets it', () => {
    const { ctx, hear, music, rooms } = bench();
    const hole = (force) => { hear.contact({ kind: 'edge', force }, 'hide', 'hit', [0, 0, -2]); return music.told.at(-2)[1]; };
    const holes = Array.from({ length: 12 }, () => { ctx.currentTime += 0.4; return hole(2); });
    expect(holes.at(-1)).toBeGreaterThan(holes[0] + 0.2);
    expect(rooms).toHaveLength(0);
    ctx.currentTime += 0.4;
    expect(hole(5)).toBeLessThan(0.01);
    expect(rooms).toHaveLength(1);
    ctx.currentTime += 8;
    expect(hole(2)).toBeCloseTo(holes[0]);
  });

  it('lands a great blow twice, the second time as the hold ends', () => {
    const thumps = (force) => contactSound({ kind: 'edge', force }, 'hide', 'hit').layers.filter((l) => l.grain === 'knock:heavy').map((l) => l.at);
    expect(thumps(3)).toHaveLength(1);
    expect(thumps(4)).toEqual([1, HOLD_MS[4]]);
    expect(thumps(5)).toEqual([1, HOLD_MS[5]]);
  });

  it('a blade alight adds to the air it cuts and to a hit that bites, and nothing to one that is turned aside', () => {
    for (const lit of ['fire', 'frost', 'storm', 'void']) {
      expect(swingSound('sword', 'light', lit).layers.length).toBeGreaterThan(swingSound('sword').layers.length);
      const hit = (answer, l) => contactSound({ kind: 'edge', force: 2 }, 'flesh', answer, 1, l).layers;
      expect(hit('hit', lit).slice(0, hit('hit').length), 'the steel is all still there').toEqual(hit('hit'));
      expect(hit('hit', lit).length).toBeGreaterThan(hit('hit').length);
      expect(hit('guarded', lit)).toEqual(hit('guarded'));
    }
  });

  it('knows what a mob is made of and how big it is', () => {
    expect([materialOf('zombie'), materialOf('skeleton'), materialOf('moss_brute'), materialOf('pig')]).toEqual(['hide', 'bone', 'stone', 'flesh']);
    expect([materialOf('oreheart'), materialOf('sworn')], 'the caves\' giant and the kneeling knight').toEqual(['stone', 'stone']);
    expect(sizeOf('zombie')).toBeCloseTo(1);
    expect(sizeOf('moss_brute')).toBeGreaterThan(1.5);
    expect(sizeOf('skitterling')).toBeLessThan(0.8);
  });

  it('stays out of the way when its bank is missing or is another file', async () => {
    const ctx = { decodeAudioData: async () => ({ length: 0 }) };
    expect(await loadGrains(ctx, (async () => ({ ok: false })))).toBeNull();
    expect(await loadGrains(ctx, (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(10) })))).toBeNull();
  });
});
