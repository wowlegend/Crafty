import vm from 'node:vm';
import { describe, it, expect } from 'vitest';
import { cardVerdict, isFatalMessage, offlineVerdict, watchTheCard } from '../../scripts/ci/prod-smoke.mjs';
import { noPicture } from '../_support/noPicture.js';

// prod-smoke is the only check that loads the bundle players get, so what is worth a test is that none of its verdicts
// says yes to a broken one, or to a reading it never took. The readings themselves are taken in the browser, in CI.
describe('prod-smoke refuses a broken bundle', () => {
  it('a real error is fatal, and the noise of a headless page is not', () => {
    for (const t of ['Uncaught TypeError: t.foo is not a function', 'Failed to load module script', 'cannot read favicon of undefined', 'Pointer Lock failed: the card was lost']) {
      expect(isFatalMessage(t), t).toBe(true);
    }
    for (const t of ['Failed to load resource: favicon.ico 404', 'NotAllowedError: A user gesture is required to request Pointer Lock.', '', null]) {
      expect(isFatalMessage(t), String(t)).toBe(false);
    }
    const gone = 'Failed to load resource: the server responded with a status of 404 (Not Found)';
    expect([isFatalMessage(gone, 'http://localhost:4173/api/hero'), isFatalMessage(gone, 'http://localhost:4173/assets/api/three.js'), isFatalMessage(gone)]).toEqual([false, true, true]);
  });

  it('a shader the card refused, or never finished, a page that built none, or a coast with no sea', () => {
    const good = { asked: 40, built: 40, refused: [], drawn: ['renderPipeline_terrain_24', 'sky dome', 'renderPipeline_water (low)_80', 'taau tiles'] };
    expect(cardVerdict(good)).toMatchObject({ ok: true });
    expect(cardVerdict({ ...good, drawn: ['renderPipeline_terrain_24', 'renderPipeline_water wakes_81'] }).line).toMatch(/without the sea and the sky/);
    expect(cardVerdict({ ...good, built: 39, refused: ['the sea: no such texture'] }).line).toMatch(/refused 1.*the sea/);
    expect(cardVerdict({ ...good, refused: ['a buffer too small'] }).ok, 'a fault nobody asked about').toBe(false);
    expect(cardVerdict({ ...good, built: 38 }).line).toMatch(/2 of 40 were never finished/);
    for (const unseen of [null, { asked: 0, built: 0, refused: [] }]) expect(cardVerdict(unseen)).toMatchObject({ ok: false, control: true });
  });

  it('a shader of the sea that the card refuses, though the page draws nothing until it is asked for a picture', async () => {
    // The page's own classes, of a card that takes any shader but a broken one; and its scripts in the order they are put on the page.
    const page = vm.createContext({ document: { documentElement: { style: {} } }, structuredClone });
    vm.runInContext(`
      var window = globalThis, scopes = [];
      var fault = (how) => (how.fragment?.module.code === 'broken' ? { message: 'Invalid ShaderModule' } : null);
      var GPUAdapter = class { async requestDevice() { return new GPUDevice(); } };
      var GPUTexture = class { label = ''; createView() { return {}; } destroy() {} }, GPUBuffer = class { destroy() {} };
      var GPURenderPassEncoder = class { setPipeline() {} draw() {} drawIndexed() {} end() {} };
      var GPUCommandEncoder = class { beginRenderPass() { return new GPURenderPassEncoder(); } copyTextureToTexture() {} finish() { return {}; } };
      var GPUDevice = class {
        addEventListener() {} pushErrorScope() { scopes.push(null); } async popErrorScope() { return scopes.pop(); }
        createCommandEncoder() { return new GPUCommandEncoder(); } createShaderModule({ code }) { return { code }; }
        createRenderPipeline(how) { scopes[scopes.length - 1] ??= fault(how); return { label: how.label }; }
        async createRenderPipelineAsync(how) { if (fault(how)) throw new Error(fault(how).message); return { label: how.label }; }
      };
      var GPUCanvasContext = class { getCurrentTexture() {} configure() {} }, GPUQueue = class { writeBuffer() {} writeTexture() {} copyExternalImageToTexture() {} submit() {} };
      (${watchTheCard})();
      var draw = (${noPicture})('the world alone');
      var made = new GPUAdapter().requestDevice().then(async (device) => {
        // three has a scope of its own round what it makes, and hears first
        const make = async (label, code) => { device.pushErrorScope(); const it = await device.createRenderPipelineAsync({ label, layout: {}, fragment: { module: device.createShaderModule({ code }) } }); await device.popErrorScope(); return it; };
        const parts = [await make('terrain', 'good'), await make('sky dome', 'good'), await make('water (low)', 'broken')];
        return () => { const pass = device.createCommandEncoder().beginRenderPass({ colorAttachments: [] }); for (const p of parts) pass.setPipeline(p); };
      });
    `, page);
    const { __smokeCard: seen, draw } = page, frame = await page.made, settled = () => new Promise((r) => setTimeout(r));
    frame();
    await settled();
    expect([seen.asked, draw.waiting(), seen.drawn.length], 'nothing is made while nothing is drawn').toEqual([0, 3, 0]);
    draw.makeAll();
    await settled();
    expect(cardVerdict(seen).line).toMatch(/refused 1 thing.*water \(low\): Invalid ShaderModule/);
    draw(false);
    frame();
    expect(Array.from(seen.drawn)).toEqual(['terrain', 'sky dome', 'water (low)']);
  });

  it('each way the offline copy can be missing', () => {
    const good = { active: true, precached: ['/', '/a.js'], expected: ['/', '/a.js'], booted: true, fromWorker: true };
    expect(offlineVerdict(good).ok).toBe(true);
    for (const broken of [{ active: false }, { precached: ['/'] }, { booted: false }, { fromWorker: false }, { expected: [] }]) {
      expect(offlineVerdict({ ...good, ...broken }).ok, JSON.stringify(broken)).toBe(false);
    }
  });
});
