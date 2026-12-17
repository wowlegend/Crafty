// The e2e suite runs a second time under three's WebGPURenderer (E2E_RENDERER=webgpu, .github/workflows/webgpu-e2e.yml;
// step 4 of docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md). tests/e2e/_fixtures.js hands every page.goto
// through withRenderer, so a spec that opens the game by its own path is opened under the flag too. This drives that
// function; whether the flag reached the canvas is read off the live page by the fixture, on CI.
import { describe, it, expect } from 'vitest';
import { withRenderer, rendererFromEnv } from '../e2e/_renderer.js';

describe('withRenderer', () => {
  it('leaves every address alone with no renderer asked for', () => {
    expect(withRenderer('/?lookbook=1', null)).toBe('/?lookbook=1');
    expect(withRenderer('/', undefined)).toBe('/');
  });

  it('adds the flag to the game path, with or without a query', () => {
    expect(withRenderer('/', 'webgpu')).toBe('/?renderer=webgpu');
    expect(withRenderer('/?perf=B&perfsec=20', 'webgpu')).toBe('/?perf=B&perfsec=20&renderer=webgpu');
    expect(withRenderer('/?lookbook=1#top', 'webgpu')).toBe('/?lookbook=1&renderer=webgpu#top');
  });

  it('adds it to a full address on the dev server too, and never twice', () => {
    expect(withRenderer('http://localhost:4179/?x=1', 'webgpu')).toBe('http://localhost:4179/?x=1&renderer=webgpu');
    expect(withRenderer('/?renderer=webgpu', 'webgpu')).toBe('/?renderer=webgpu');
  });

  it('leaves an address that names its own renderer as it is: a spec that asks for WebGPU gets it under the WebGL suite', () => {
    expect(withRenderer('/?renderer=webgpu', 'webgl')).toBe('/?renderer=webgpu');
    expect(withRenderer('http://localhost:4179/?renderer=webgl&x=1', 'webgpu')).toBe('http://localhost:4179/?renderer=webgl&x=1');
  });

  it('leaves a page that is not the game alone', () => {
    expect(withRenderer('/tests/e2e/_fog-probe.html', 'webgpu')).toBe('/tests/e2e/_fog-probe.html');
    expect(withRenderer('about:blank', 'webgpu')).toBe('about:blank');
  });
});

describe('rendererFromEnv', () => {
  it('is webgpu or the page\'s own pick for exactly those values, and the WebGL renderer otherwise', () => {
    expect(rendererFromEnv({ E2E_RENDERER: 'webgpu' })).toBe('webgpu');
    expect(rendererFromEnv({ E2E_RENDERER: 'default' })).toBe(null);
    expect(rendererFromEnv({ E2E_RENDERER: 'WebGPU' })).toBe('webgl');
    expect(rendererFromEnv({})).toBe('webgl');
  });
});
