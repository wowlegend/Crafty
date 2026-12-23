import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { compileWorld, createWarmGate } from './warmWorld.js';

// A renderer that keeps three r187's contract for compileAsync: it reads its target, its MRT and its opaque and transparent
// switches as it is called, works in slices, and between them restores the target and the MRT it was called under.
function renderer({ slices = 3 } = {}) {
  const r = {
    target: null, mrt: null, opaque: true, transparent: true, log: [], between: [],
    getRenderTarget() { return this.target; }, setRenderTarget(t) { this.target = t; },
    getMRT() { return this.mrt; }, setMRT(m) { this.mrt = m; },
    async compileAsync(scene, camera) {
      const under = { target: this.target, mrt: this.mrt };
      this.log.push({ scene, camera, ...under, opaque: this.opaque, transparent: this.transparent, background: scene.background });
      for (let i = 0; i < slices; i++) {
        this.under = under;
        this.setRenderTarget(under.target); this.setMRT(under.mrt);
        this._finishPreCompile();
        await null;
        this.between.push([this.target, this.mrt]); // what a frame drawn here would find
      }
    },
  };
  Object.setPrototypeOf(r, { _finishPreCompile() { this.setRenderTarget(this.under.target); this.setMRT(this.under.mrt); } });
  return r;
}
const world = (over = {}) => ({
  scene: Object.assign(new THREE.Scene(), { background: new THREE.Color('red') }), camera: {}, renderTarget: 'worldTarget', getMRT: () => 'four',
  opaque: true, transparent: false, transparentMRT: 'blended',
  viewmodel: { hands: new THREE.Group().add(new THREE.Mesh()), scene: new THREE.Scene(), camera: {} }, ...over,
});

describe("the world's shaders, built ahead", () => {
  it("builds the opaque, the transparent and the hands' draws as the pass makes them, and leaves no frame its targets", async () => {
    const r = renderer(), w = world(), { background } = w.scene;
    await compileWorld(r, w);
    expect(r.log).toMatchObject([
      { scene: w.scene, target: 'worldTarget', mrt: 'four', opaque: true, transparent: false, background },
      { scene: w.scene, target: 'worldTarget', mrt: 'blended', opaque: false, transparent: true, background: null },
      { scene: w.viewmodel.scene, camera: w.viewmodel.camera, target: 'worldTarget', mrt: 'four', opaque: true, transparent: true },
    ]);
    expect(r.between.length).toBe(9);
    expect(new Set(r.between.map(String))).toEqual(new Set([',']));
    expect([r.target, r.mrt, r.opaque, r.transparent, w.scene.background]).toEqual([null, null, true, true, background]);
    expect(Object.hasOwn(r, '_finishPreCompile')).toBe(false);
  });

  it('a second build waits for the first, and one that fails stops neither', async () => {
    const r = renderer();
    const bad = world({ scene: Object.assign(new THREE.Scene(), { name: 'bad' }) });
    const ok = r.compileAsync;
    r.compileAsync = function compileAsync(scene, camera) { return scene.name === 'bad' ? Promise.reject(new Error('lost')) : ok.call(this, scene, camera); };
    const a = compileWorld(r, bad), b = compileWorld(r, world({ transparentMRT: null, transparent: true }));
    await expect(a).rejects.toThrow('lost');
    await b;
    expect(r.log.map((l) => l.mrt)).toEqual(['four', 'four']);
    expect(new Set(r.between.map(String))).toEqual(new Set([',']));
  });

  it('three still restores through the method this steps into', () => {
    expect(typeof WebGPURenderer.prototype.compileAsync).toBe('function');
    expect(typeof WebGPURenderer.prototype._finishPreCompile).toBe('function');
  });
});

describe('the gate a frame passes', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('holds a covered frame while a material nobody has drawn is built, once a material', async () => {
    const scene = new THREE.Scene();
    let asked = 0, done;
    const gate = createWarmGate(scene, () => { asked += 1; return new Promise((r) => { done = r; }); });
    expect(gate.hold(true), 'an empty scene').toBe(false);
    const a = new THREE.MeshBasicMaterial(), b = new THREE.MeshBasicMaterial();
    scene.add(new THREE.Mesh(undefined, a));
    expect(gate.hold(true)).toBe(true);
    await settle();
    scene.add(new THREE.Mesh(undefined, [a, b]));
    expect(gate.hold(true), 'still building').toBe(true);
    expect(asked).toBe(1);
    done();
    await settle();
    expect(gate.hold(true), 'the one that came meanwhile is built next').toBe(true);
    await settle();
    expect(asked).toBe(2);
    done();
    await settle();
    expect(gate.hold(true)).toBe(false);
    expect(gate.hold(true)).toBe(false);
    expect(asked).toBe(2);
  });

  it('never holds play, and a build that fails lets the frame through to report it', async () => {
    const scene = new THREE.Scene().add(new THREE.Mesh());
    const gate = createWarmGate(scene, () => Promise.reject(new Error('lost')));
    expect(gate.hold(false)).toBe(false);
    expect(gate.hold(true)).toBe(true);
    expect(gate.hold(false), 'the title went while it was building').toBe(false);
    await settle();
    expect(gate.hold(true)).toBe(false);
  });
});
