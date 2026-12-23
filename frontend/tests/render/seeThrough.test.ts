import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, PerspectiveCamera, ShaderLib, UniformsUtils } from 'three';
import { lookPast, seeThrough, sightline } from '../../src/render/seeThrough.ts';

describe('a great body opens round the hero it hides', () => {
  // three's own shader text is what the hole is cut into: a new version of it that lost one of these lines would close the hole and say nothing.
  it.each([['physical', () => new MeshStandardMaterial()], ['basic', () => new MeshBasicMaterial()]] as const)('is cut into the %s material', (name, make) => {
    const { vertexShader, fragmentShader, uniforms } = ShaderLib[name], shader = { vertexShader, fragmentShader, uniforms: UniformsUtils.clone(uniforms) };
    const m = seeThrough(make());
    m.onBeforeCompile(shader as unknown as Parameters<typeof m.onBeforeCompile>[0], null as never);
    expect(shader.uniforms.uSight).toBe(sightline);
    expect(shader.fragmentShader).toMatch(/uniform vec4 uSight;[\s\S]*< gone\) discard;/);
    for (const text of [shader.vertexShader, shader.fragmentShader]) expect(text.match(/varying vec3 vViewPosition;/g)).toHaveLength(1);
    expect(shader.vertexShader).toContain('vViewPosition = -');
    expect(m.customProgramCacheKey()).not.toBe(make().customProgramCacheKey());
  });
  it('leaves a place its floor', () => {
    const { vertexShader, fragmentShader, uniforms } = ShaderLib.lambert, shader = { vertexShader, fragmentShader, uniforms: UniformsUtils.clone(uniforms) }, m = seeThrough(new MeshLambertMaterial(), true);
    m.onBeforeCompile(shader as unknown as Parameters<typeof m.onBeforeCompile>[0], null as never);
    expect(shader.fragmentShader).toMatch(/viewMatrix[^\n]*gone = 0\.0;[\s\S]*< gone\) discard;/);
    expect(m.customProgramCacheKey()).not.toBe(seeThrough(new MeshLambertMaterial()).customProgramCacheKey());
  });
  it('knows where the hero is from the lens', () => {
    const c = new PerspectiveCamera(); c.position.set(0, 0, 5); c.updateMatrixWorld();
    lookPast(c, 0, 1, 0, 1);
    expect(sightline.value.toArray()).toEqual([0, 1, -5, 1]);
  });
});
