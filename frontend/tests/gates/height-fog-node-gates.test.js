import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { float } from 'three/tsl';
import { createHeightFogNode, mistDepthNode } from '../../src/render/heightFogNode.js';
import { airOf, makeAir, MIST_FLOOR } from '../../src/render/air.js';
import { sampleMood } from '../../src/render/mood.js';
import { skyWeather } from '../../src/render/skyWeather.js';
import { WEATHER } from '../../src/game/weather.js';
import { evalNode } from './_nodeEval.js';
import { buildNodeMesh } from './_nodeBuild.js';

// The air every fogged material stands in under WebGPU (render/air.js, render/heightFogNode.js).
const air = (cycle, mood = 0) => airOf(sampleMood(mood, cycle), mood, makeAir());

describe('the hour\'s air', () => {
  it('is clear at noon, with mist in the low ground at dawn and by night', () => {
    expect(air(0.25).clear).toBeGreaterThan(1500);
    expect(air(0.02).mist).toBeGreaterThan(air(0.25).mist * 20);
    expect(air(0.75).mist).toBeGreaterThan(air(0.25).mist * 5);
  });

  it('closes in under a storm, and round a boss until the arena is the world', () => {
    expect(air(0.25, 1).clear).toBeLessThan(air(0.25).clear * 0.4);
    expect(air(0.25, 2).clear).toBeLessThan(60);
  });

  it('closes in under fog, a blizzard and a dust storm, and leaves a rainstorm the reach it has', () => {
    const under = (w) => airOf(sampleMood(w.storm, 0.25), w.storm, makeAir(), { ...skyWeather, ...w }).clear;
    expect(under(WEATHER.fog)).toBeLessThan(150);
    expect(under({ ...WEATHER.storm, rain: 0, snow: 1 })).toBeLessThan(100);
    expect(under({ ...WEATHER.storm, rain: 0, dust: 1 })).toBeLessThan(100);
    expect(under(WEATHER.storm)).toBeCloseTo(under({ storm: WEATHER.storm.storm }), 6);
  });

  it('is finite and never glows past the sky at any hour', () => {
    for (let f = 0; f < 1; f += 0.01) {
      const a = air(f);
      for (const v of [a.clear, a.mist, a.warmth, ...a.color.toArray(), ...a.mistColor.toArray()]) expect(Number.isFinite(v) && v >= 0).toBe(true);
    }
  });
});

describe('the air of each country', () => {
  const land = (k) => ({ at: 40, veil: 0, clear: 1, tone: 0, tint: new THREE.Color(1, 1, 1), ...k });
  const over = (cycle, k, mood = 0) => airOf(sampleMood(mood, cycle), mood, makeAir(), undefined, land(k));
  it('leaves a meadow the hour\'s own, and a swamp steams at noon', () => {
    expect(over(0.25, {}).mist).toBe(air(0.25).mist);
    expect(over(0.25, { veil: 0.8 }).mist).toBeGreaterThan(air(0.25).mist * 10);
  });
  it('takes the country\'s colour and none of its light, so that no night glows', () => {
    const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, gold = { tone: 1, tint: new THREE.Color('#f0c78c') };
    for (const f of [0.02, 0.25, 0.5, 0.75]) {
      expect(lum(over(f, gold).color)).toBeCloseTo(lum(air(f).color), 5);
      expect(over(f, gold).color.r / over(f, gold).color.b).toBeGreaterThan(air(f).color.r / air(f).color.b);
    }
  });
});

describe('mist', () => {
  const depth = (y0, y1, d) => evalNode(mistDepthNode(float(0.007), float(y0), float(y1), float(d), float(MIST_FLOOR)));
  it('lies in the valley: looking down into it is thick, along a ridge is clear, and level sight has no seam', () => {
    expect(depth(60, MIST_FLOOR, 500)).toBeGreaterThan(depth(60, 60, 500) * 4);
    expect(depth(40, 40.05, 500)).toBeCloseTo(depth(40, 40.2, 500), 1);
    expect(depth(40, 60, 500)).toBeCloseTo(depth(60, 40, 500), 2); // the same air both ways
  });
});

describe('the scene fog node', () => {
  it('builds with nothing logged', async () => {
    const mesh = new W.Mesh(new W.BoxGeometry(), new W.MeshStandardNodeMaterial());
    const { fragment, logged } = await buildNodeMesh(mesh, new W.Scene(), undefined, { fogNode: createHeightFogNode() });
    expect(logged).toEqual([]);
    expect(fragment).toContain('exp(');
  });
});
