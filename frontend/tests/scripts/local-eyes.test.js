import { describe, expect, it } from 'vitest';
import { camPose, parseShots, softwareLaunch } from '../../scripts/visual/local-eyes.mjs';

describe('local-eyes', () => {
  it('reads places and bearings with their time of day', () => {
    const [hearth, eye] = parseShots('hearth@0.5, eye:120');
    expect(hearth).toMatchObject({ name: 'hearth-0.50', cycle: 0.5, place: { id: 'hearth' } });
    expect(eye).toEqual({ name: 'eye-120-0.25', heading: 120, cycle: 0.25 });
  });

  it('stages a monster at a moment, at rest when none is named', () => {
    const [rest, windup] = parseShots('mob:duskhound,mob:zombie/windup@0.5');
    expect(rest).toMatchObject({ name: 'mob-duskhound-0.25', mobs: [{ type: 'duskhound', moment: 'idle', elite: null }] });
    expect(windup).toMatchObject({ name: 'mob-zombie-windup-0.50', mobs: [{ type: 'zombie', moment: 'windup' }] });
  });

  it('stages several monsters side by side, each of its own rank, on the bearing asked for', () => {
    const [{ heading, mobs }] = parseShots('mob:zombie/idle/blood+moss_brute/windup/bloodlord:20@0.7');
    expect(heading).toBe(20);
    expect(mobs.map((m) => [m.type, m.moment, m.elite])).toEqual([['zombie', 'idle', 'blood'], ['moss_brute', 'windup', 'bloodlord']]);
    expect(mobs[1].side - mobs[0].side).toBeGreaterThan(1.5);
  });

  it('reads a free camera over the ground, and looks where it is told', () => {
    const [shot] = parseShots('cam:-60/40/3/90/0@0.5');
    expect(shot.cam).toEqual({ x: -60, z: 40, up: 3, heading: 90, pitch: 0 });
    const pose = camPose(shot.cam);
    expect(pose.lookAt[0] - pose.position[0]).toBeCloseTo(20); // 90 is east, +x
    expect(pose.position[1]).toBeGreaterThan(30);
  });

  it('refuses a place, bearing or time nobody defined, naming it', () => {
    expect(() => parseShots('atlantis@0.5')).toThrow(/no place "atlantis"/);
    expect(() => parseShots('eye:north')).toThrow(/bearing/);
    expect(() => parseShots('hearth@1.5')).toThrow(/time of day/);
  });

  it('gives WebGPU the driver it needs, and leaves WebGL without the WebGPU switches', () => {
    const gpu = softwareLaunch('/x/chromium', 'webgpu');
    expect(gpu.env.VK_ICD_FILENAMES).toBe('/x/vk_swiftshader_icd.json');
    expect(gpu.args).toContain('--enable-features=Vulkan');
    expect(softwareLaunch('/x/chromium', 'webgl').args.join(' ')).not.toMatch(/webgpu|Vulkan/);
  });
});
