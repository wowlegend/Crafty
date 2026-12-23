import { describe, it, expect } from 'vitest';
import { createChunkStreamer, chunkOrder, footingChunks, IN_FLIGHT, LAND_PER_FRAME } from '../../src/world/chunkStreamer.js';

/** A streamer over a worker that answers when told to, in the order asked. */
function rig() {
  const queue = [];
  const log = { asked: [], unloaded: [], publishes: 0, standing: {} };
  const s = createChunkStreamer({
    request: (cx, cz) => { queue.push({ cx, cz }); log.asked.push(`${cx}_${cz}`); },
    unload: (cx, cz) => log.unloaded.push(`${cx}_${cz}`),
    publish: (c) => { log.publishes += 1; log.standing = c; },
  });
  const answer = (opts) => { const p = queue.shift(); if (p) s.arrived({ ...p, positions: [] }, opts); return p; };
  const fill = (opts) => { let n = 0; while (answer(opts)) n += 1; return n; };
  return { s, log, queue, answer, fill };
}
const keys = (standing) => Object.keys(standing).sort();

describe('the order chunks are asked for in', () => {
  it('starts with the four chunks round the spawn corner, whatever way the player faces', () => {
    for (const [hx, hz] of [[0, 0], [0, -1], [1, 0], [0.6, 0.8]]) {
      const first = chunkOrder(0, 0, 4, hx, hz).slice(0, 4).map(([x, z]) => `${x}_${z}`).sort();
      expect(first).toEqual(['-1_-1', '-1_0', '0_-1', '0_0']);
    }
  });

  it('covers the tier square once each, and goes outward', () => {
    const o = chunkOrder(8, 8, 4);
    expect(o.length).toBe(81);
    expect(new Set(o.map(String)).size).toBe(81);
    const ring = o.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z)));
    expect(ring[0]).toBe(0);
    expect(Math.max(...ring.slice(0, 9))).toBe(1);
    expect(ring.at(-1)).toBe(4);
  });

  it('asks for what is ahead before what is behind at the same distance', () => {
    const o = chunkOrder(8, 8, 4, 1, 0).map(String);
    expect(o.indexOf('3,0')).toBeLessThan(o.indexOf('-3,0'));
    const back = chunkOrder(8, 8, 4, -1, 0).map(String);
    expect(back.indexOf('-3,0')).toBeLessThan(back.indexOf('3,0'));
  });

  it('names the chunks a body stands on', () => {
    expect(footingChunks(0, 0).sort()).toEqual(['-1_-1', '-1_0', '0_-1', '0_0']);
    expect(footingChunks(8, 8)).toEqual(['0_0']);
    expect(footingChunks(16.5, 8).sort()).toEqual(['0_0', '1_0']);
  });
});

describe('asking', () => {
  it('keeps IN_FLIGHT asked for, and asks again as each comes back, with no clock', () => {
    const { s, log, answer, fill } = rig();
    s.follow({ x: 0, z: 0, radius: 4 });
    expect(log.asked.length).toBe(IN_FLIGHT);
    answer();
    expect(log.asked.length).toBe(IN_FLIGHT + 1);
    expect(fill()).toBe(80);
    expect(keys(log.standing).length).toBe(81);
    expect(s.pending()).toBe(0);
    expect(new Set(log.asked).size, 'a chunk was asked for twice').toBe(81);
  });

  it('turns to the new square when the player crosses into another chunk', () => {
    const { s, log, fill } = rig();
    s.follow({ x: 8, z: 8, radius: 2 });
    fill();
    const before = log.asked.length;
    s.follow({ x: 24, z: 8, radius: 2 });
    fill();
    expect(log.asked.slice(before).sort()).toEqual(['3_-1', '3_-2', '3_0', '3_1', '3_2'].sort());
  });

  it('drops a chunk that was asked for and left behind before it was built, and can ask for it again', () => {
    const { s, log, fill } = rig();
    s.follow({ x: 8, z: 8, radius: 2 });
    s.follow({ x: 1000, z: 8, radius: 2 });
    fill();
    expect(log.unloaded.length).toBe(IN_FLIGHT);
    expect(keys(log.standing).length).toBe(25);
    s.follow({ x: 8, z: 8, radius: 2 });
    s.cull();
    fill();
    expect(log.standing['0_0']).toBeTruthy();
    expect(keys(log.standing).length).toBe(25);
  });

  it('asks for everything again after a wipe', () => {
    const { s, log, fill } = rig();
    s.follow({ x: 0, z: 0, radius: 2 });
    fill();
    s.wipe();
    expect(keys(log.standing)).toEqual([]);
    s.follow({ x: 0, z: 0, radius: 2 });
    fill();
    expect(keys(log.standing).length).toBe(25);
  });
});

describe('landing', () => {
  it('lands LAND_PER_FRAME new chunks a frame in play, in the order they came, and more on a backlog', () => {
    const { s, log, answer, queue } = rig();
    s.follow({ x: 0, z: 0, radius: 4 });
    answer({ hold: true }); answer({ hold: true });
    expect(log.publishes).toBe(0);
    s.landFrame();
    expect(keys(log.standing)).toEqual([log.asked[0]]);
    expect(keys(log.standing).length).toBe(LAND_PER_FRAME);
    s.landFrame();
    expect(keys(log.standing).length).toBe(2 * LAND_PER_FRAME);
    while (queue.length) answer({ hold: true });
    let frames = 0;
    while (keys(log.standing).length < 81 && frames < 81) { s.landFrame(); frames += 1; }
    expect(keys(log.standing).length).toBe(81);
    expect(frames).toBeLessThan(30);
  });

  it('never holds back an edit: a standing chunk takes its new mesh at once', () => {
    const { s, log, fill } = rig();
    s.follow({ x: 0, z: 0, radius: 2 });
    fill();
    const edited = { cx: 0, cz: 0, positions: [1], editSeq: 7 };
    s.arrived(edited, { hold: true });
    expect(log.standing['0_0'].meshData).toBe(edited);
  });

  it('lands the newest mesh of a chunk edited while it waited', () => {
    const { s, log, answer } = rig();
    s.follow({ x: 0, z: 0, radius: 2 });
    const p = answer({ hold: true });
    const newer = { cx: p.cx, cz: p.cz, positions: [1], editSeq: 3 };
    s.arrived(newer, { hold: true });
    s.landAll();
    expect(log.standing[`${p.cx}_${p.cz}`].meshData).toBe(newer);
    expect(log.asked.length, 'the second mesh of one request was counted as another answer').toBe(IN_FLIGHT + 1);
  });
});

describe('a re-mesh that leaves out what an edit did not touch', () => {
  const meadow = { count: 3 }, trees = new Float32Array(5), treeShape = { positions: new Float32Array(3) };

  it('takes it from the mesh that stands, or that waits to land, as the very same arrays', () => {
    const { s, log, answer } = rig();
    s.follow({ x: 0, z: 0, radius: 2 });
    const { cx, cz } = answer();
    const at = () => log.standing[`${cx}_${cz}`].meshData;
    s.arrived({ cx, cz, positions: [1], meadow, trees, treeShape, kept: [] });
    s.arrived({ cx, cz, positions: [2], meadow: { count: 2 }, kept: ['trees', 'treeShape'] });
    expect([at().positions, at().meadow.count]).toEqual([[2], 2]);
    expect(at().trees).toBe(trees);
    expect(at().treeShape).toBe(treeShape);
    const next = answer({ hold: true });
    s.arrived({ cx: next.cx, cz: next.cz, positions: [1], meadow, trees, treeShape, kept: [] }, { hold: true });
    s.arrived({ cx: next.cx, cz: next.cz, positions: [3], kept: ['meadow', 'trees', 'treeShape'] }, { hold: true });
    s.landAll();
    const landed = log.standing[`${next.cx}_${next.cz}`].meshData;
    expect(landed.positions).toEqual([3]);
    expect(landed.meadow).toBe(meadow);
  });

  it('puts a regrown meadow into the mesh that stands, so nothing else of the chunk is built again', () => {
    const { s, log, answer } = rig();
    s.follow({ x: 0, z: 0, radius: 2 });
    const { cx, cz } = answer();
    s.arrived({ cx, cz, positions: [1], meadow, trees, treeShape, kept: [] });
    const before = log.standing[`${cx}_${cz}`].meshData, publishes = log.publishes, grown = { count: 12 };
    s.regrown({ cx, cz, meadow: grown });
    expect(log.publishes).toBe(publishes + 1);
    expect(log.standing[`${cx}_${cz}`].meshData).toBe(before);
    expect(before.meadow).toBe(grown);
    const next = answer({ hold: true });
    s.regrown({ cx: next.cx, cz: next.cz, meadow: grown });
    s.landAll();
    expect(log.standing[`${next.cx}_${next.cz}`].meshData.meadow, 'a chunk waiting to land').toBe(grown);
    s.regrown({ cx: 90, cz: 90, meadow: grown }); // dropped since: nothing to put it in
    expect(log.standing['90_90']).toBeUndefined();
  });

  it('is not drawn where no mesh of the chunk is held: the whole one is on its way', () => {
    const { s, log } = rig();
    s.follow({ x: 0, z: 0, radius: 2 });
    s.arrived({ cx: 0, cz: 0, positions: [1], kept: ['meadow'] });
    expect(log.standing['0_0']).toBeUndefined();
  });
});

describe('a request the worker throws on', () => {
  it('gives its place to the next chunk, so the world still fills round the hole', () => {
    const { s, log, queue, fill } = rig();
    s.follow({ x: 8, z: 8, radius: 2 });
    for (let i = 0; i < IN_FLIGHT; i++) { queue.shift(); s.lost(); }
    fill();
    expect(keys(log.standing).length).toBe(25 - IN_FLIGHT);
  });
});

describe('leaving', () => {
  it('keeps two rings past the square as the player walks', () => {
    const { s, log, fill } = rig();
    s.follow({ x: 8, z: 8, radius: 2 });
    fill();
    s.follow({ x: 40, z: 8, radius: 2 });
    s.cull();
    expect(log.unloaded).toEqual([]);
    s.follow({ x: 56, z: 8, radius: 2 });
    s.cull();
    expect(new Set(log.unloaded.map((k) => k.split('_')[0]))).toEqual(new Set(['-2']));
  });

  it('gives a tier step down its chunks back, a few a tick', () => {
    const { s, log, fill } = rig();
    s.follow({ x: 8, z: 8, radius: 4 });
    fill();
    s.follow({ x: 8, z: 8, radius: 2 });
    s.cull();
    expect(log.unloaded.length).toBe(4);
    for (let i = 0; i < 40; i++) s.cull();
    expect(keys(log.standing).length).toBeLessThanOrEqual(49);
    expect(keys(log.standing).length).toBeGreaterThanOrEqual(25);
  });
});
