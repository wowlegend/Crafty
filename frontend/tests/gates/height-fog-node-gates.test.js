import { describe, it, expect } from 'vitest';
import * as W from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { airBetween, createHeightFogNode, mistDepthNode } from '../../src/render/heightFogNode.js';
import { airOf, makeAir, MIST_FLOOR } from '../../src/render/air.js';
import { sampleMood, skyFrameRef } from '../../src/render/mood.js';
import { breathe, countryNow } from '../../src/render/countryAir.ts';
import { eyeLight, followEyeLight, hearEyeLight } from '../../src/world/caves/eyeLight.ts';
import { setPlayerPoint } from '../../src/game/playerPoint.ts';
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
    const airIn = (w) => airOf(sampleMood(w.storm, 0.25), w.storm, makeAir(), { ...skyWeather, ...w }), under = (w) => airIn(w).clear;
    // A fog is a haze as high as one can climb, and at least as much again lies as mist in the low ground.
    expect(under(WEATHER.fog)).toBeLessThan(160);
    expect(airIn(WEATHER.fog).mist * under(WEATHER.fog)).toBeGreaterThan(1);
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

describe('mist', () => {
  const depth = (y0, y1, d) => evalNode(mistDepthNode(float(0.007), float(y0), float(y1), float(d)));
  it('lies in the valley: looking down into it is thick, along a ridge is clear, and level sight has no seam', () => {
    expect(depth(60, MIST_FLOOR, 500)).toBeGreaterThan(depth(60, 60, 500) * 4);
    expect(depth(40, 40.05, 500)).toBeCloseTo(depth(40, 40.2, 500), 1);
    expect(depth(40, 60, 500)).toBeCloseTo(depth(60, 40, 500), 2); // the same air both ways
  });
});

describe('from a summit, over a wood, at noon', () => {
  const wood = (floor, valley) => airOf(sampleMood(0, 0.25), 0, makeAir(), { ...skyWeather, storm: 0, fog: 0, snow: 0, dust: 0, rain: 0 }, { ...countryNow, thick: 0.0016, mist: 0.6, floor, valley });
  it('the mist of the wood goes up a slope with the walker and is left behind under the top', () => {
    expect(wood(45, 30).floor).toBeGreaterThan(43);
    expect(wood(45, 30).mist).toBeCloseTo(wood(30, 30).mist, 6);
    expect(wood(190, 40).mist).toBeLessThan(wood(30, 30).mist * 0.1);
    expect(wood(190, 40).floor).toBeLessThan(60);
  });
  it('the clear air is thin up there, and as thick as ever over low land', () => {
    breathe(['plains'], 30, 30, Infinity); sampleMood(0, 0.25, skyFrameRef.current);
    const haze = (y0, y1) => evalNode(airBetween(vec3(0, y1, 1000), vec3(0, y0, 0), float(1000)).haze);
    expect(haze(190, 190)).toBeLessThan(haze(190, MIST_FLOOR) * 0.6);
    expect(haze(190, MIST_FLOOR)).toBeLessThan(haze(MIST_FLOOR, MIST_FLOOR) * 0.6);
    expect(haze(190, 60)).toBeCloseTo(haze(60, 190), 3);
  });
});

describe('in a cave under a swamp, by day', () => {
  // The land's own height is 50, the eye stands 20 m under it and the mouth is 20 m away.
  const eye = [0, 30, 0];
  /** What of a thing's own light is lost on the way from (x, y, z) to the eye, 0 to 1. */
  const lost = (x, y, z) => {
    const { haze, mist } = airBetween(vec3(x, y, z), vec3(...eye), float(Math.hypot(x - eye[0], y - eye[1], z - eye[2])));
    return 1 - Math.exp(-evalNode(haze) - evalNode(mist));
  };
  it('its far wall is seen clearly, and the land past its mouth keeps its air', () => {
    breathe(['swamp'], 50, 45, Infinity);
    sampleMood(0, 0.25, skyFrameRef.current);
    setPlayerPoint({ x: 0, y: 29, z: 0 });
    const see = (told) => { hearEyeLight(told); followEyeLight(100); return { wall: lost(-27, 30, 0), past: lost(60, 40, 0) }; };
    const open = see({ bright: 1, out: null }), within = see({ bright: 0, out: { x: 20, y: 34, z: 0 } });
    expect(eyeLight.open, 'SETUP: it is dark in there').toBeLessThan(0.1);
    expect(open.wall, 'SETUP: a swamp\'s mist is thick').toBeGreaterThan(0.2);
    expect(within.wall).toBeLessThan(0.05);
    expect(within.past).toBeCloseTo(open.past, 5);
    see({ bright: 1, out: null });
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
