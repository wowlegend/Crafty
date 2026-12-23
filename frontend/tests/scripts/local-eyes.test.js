import { describe, expect, it } from 'vitest';
import { parseShots, softwareLaunch } from '../../scripts/visual/local-eyes.mjs';

describe('local-eyes', () => {
  it('reads places and bearings with their time of day', () => {
    const [hearth, eye] = parseShots('hearth@0.5, eye:120');
    expect(hearth).toMatchObject({ name: 'hearth-0.50', cycle: 0.5, place: { id: 'hearth' } });
    expect(eye).toEqual({ name: 'eye-120-0.25', heading: 120, cycle: 0.25 });
  });

  it('stages a monster at a moment, at rest when none is named', () => {
    const [rest, windup] = parseShots('mob:duskhound,mob:zombie/windup@0.5');
    expect(rest).toMatchObject({ name: 'mob-duskhound-0.25', mob: { type: 'duskhound', moment: 'idle' } });
    expect(windup).toMatchObject({ name: 'mob-zombie-windup-0.50', mob: { type: 'zombie', moment: 'windup' } });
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
