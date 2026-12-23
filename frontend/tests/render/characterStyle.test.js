import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { getToonGradient, installRim, TOON, OUTLINE, RIM } from '../../src/render/characterStyle.js';

describe('characterStyle', () => {
  it('the toon ramp has a shade side, a lit side and one short soft turn between them', () => {
    const g = getToonGradient();
    expect(getToonGradient()).toBe(g); // memoized: every toon material shares it
    expect(g.magFilter).toBe(THREE.LinearFilter);
    const row = Array.from({ length: g.image.width }, (_, i) => g.image.data[i * 4] / 255);
    expect(row[0]).toBeCloseTo(TOON.shadow, 2);
    expect(row.at(-1)).toBeCloseTo(TOON.lit, 2);
    for (let i = 1; i < row.length; i++) expect(row[i]).toBeGreaterThanOrEqual(row[i - 1]);
    const turning = row.filter((v) => v > TOON.shadow + 0.01 && v < TOON.lit - 0.01).length / row.length;
    expect(turning, 'the turn is a gradient, not a band').toBeLessThan(0.25);
    expect(turning, 'the turn is a hard step again: it cuts sculpted faces into islands').toBeGreaterThan(0.08);
  });

  it('installRim wires fresnel uniforms + a stable program cache key', () => {
    const m = new THREE.MeshToonMaterial();
    installRim(m, { color: '#bfe2ff', power: 2.5, strength: 0.35 });
    expect(m.userData.rim.uRimColor.value).toBeInstanceOf(THREE.Color);
    expect(m.userData.rim.uRimPower.value).toBeCloseTo(2.5);
    expect(m.userData.rim.uRimStrength.value).toBeCloseTo(0.35);
    expect(typeof m.onBeforeCompile).toBe('function');
    expect(m.customProgramCacheKey()).toBe('mobToonRim');
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <common>\n#include <dithering_fragment>' };
    m.onBeforeCompile(shader);
    expect(shader.uniforms.uRimStrength).toBe(m.userData.rim.uRimStrength);
    expect(shader.fragmentShader).toContain('uRimColor');
    expect(shader.fragmentShader).toContain('uRimStrength');
    // ordering guard (regression vs a future three chunk rename): rim write
    // lands AFTER <common> uniform decls and BEFORE the dithering include.
    const fs = shader.fragmentShader;
    expect(fs.indexOf('gl_FragColor.rgb +=')).toBeGreaterThan(fs.indexOf('#include <common>'));
    expect(fs.indexOf('gl_FragColor.rgb +=')).toBeLessThan(fs.indexOf('#include <dithering_fragment>'));
  });

  it('config constants are in sane stylized ranges', () => {
    expect(TOON.shadow).toBeGreaterThan(0.3);
    expect(TOON.shadow).toBeLessThan(TOON.lit);
    expect(OUTLINE.mob.thickness).toBeGreaterThan(0);
    expect(RIM.strength).toBeGreaterThan(0);
  });
});
