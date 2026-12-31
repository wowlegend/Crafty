import { expect, it } from 'vitest';
import { Color, Scene } from 'three';
import type { RenderPipeline } from 'three/webgpu';
import { drawWhole } from './afterThrow.ts';

it('puts the renderer and the scene back as they stood when a draw throws, and leaves a whole frame alone', () => {
  const target = { of: 'a pass' }, scene = new Scene(), context = {};
  let on: unknown = null, mrt: unknown = null, asked: unknown = null;
  const renderer = {
    _callDepth: -1, _currentRenderContext: null as unknown, _currentRenderBundle: null, _currentRenderObjectFunction: null, _handleObjectFunction: null, lighting: { _cache: [] as unknown[] }, xr: { enabled: false },
    toneMapping: 4, toneMappingExposure: 1, outputColorSpace: 'srgb', dithering: false, autoClear: true, autoClearColor: true, autoClearDepth: true, autoClearStencil: true, opaque: true, transparent: true,
    getRenderTarget: () => on, setRenderTarget: (t: unknown) => { on = t; }, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, getRenderObjectFunction: () => asked, setRenderObjectFunction: (f: unknown) => { asked = f; },
    getPixelRatio: () => 1, setPixelRatio: () => {}, getMRT: () => mrt, setMRT: (m: unknown) => { mrt = m; }, getClearColor: (c: Color) => c.set('#102030'), setClearColor: () => {}, getClearAlpha: () => 1, getScissorTest: () => false, setScissorTest: () => {},
  };
  const inside = (throws: boolean) => ({ renderer, render() { renderer._callDepth = 1; renderer._currentRenderContext = context; renderer.lighting._cache.push(1); on = mrt = asked = target; renderer.toneMapping = 0; renderer.transparent = false; scene.overrideMaterial = target as never; if (throws) throw new Error('a texture that is not there yet'); } }) as unknown as RenderPipeline;
  const stands = () => [renderer._callDepth, renderer._currentRenderContext, renderer.lighting._cache.length, on, mrt, asked, renderer.toneMapping, renderer.transparent, scene.overrideMaterial];
  const before = stands();
  expect(() => drawWhole(inside(true), scene)).toThrow('not there yet');
  expect(stands()).toEqual(before);
  drawWhole(inside(false), scene);
  expect(renderer._callDepth).toBe(1);
});
