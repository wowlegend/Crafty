// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest';
import React from 'react';
import * as W from 'three/webgpu';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
// drei's real Outlines, imported through the ESM fiber above (the form-gauntlet gate's mapping), for the default.
vi.mock('@react-three/drei', async () => ({ Outlines: (await import('@react-three/drei/core/Outlines.js')).Outlines }));
const { mountR3F } = await import('./_r3f.jsx');
const { NodeOutlines, createOutlineNodeMaterial } = await import('../../src/render/outlineNode.jsx');
const { Outlines, setOutlinesComponent, outlinesComponent } = await import('../../src/render/Outlines.jsx');
const { buildNodeMesh, referenceValue } = await import('./_nodeBuild.js');

/**
 * THE INK OUTLINE UNDER THE WEBGPU RENDERER (docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, step 2). drei's
 * <Outlines> draws its hull with a ShaderMaterial, which three's WebGPURenderer does not draw: no mob, boss, prop or
 * gauntlet had its ink line under the flag. render/outlineNode.jsx is the same hull with a node material. No GPU here:
 * the material is built by three's GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders and the programs are read,
 * and the component is mounted through R3F's own reconciler (tests/gates/_r3f.jsx).
 */

const VALUES = { thickness: ['float', 2.5], size: ['vec2', new W.Vector2(1280, 800)], color: ['color', new W.Color('#1A1A1F')], opacity: ['float', 1] };

const built = {};
const mats = [];
beforeAll(async () => {
  for (const [name, Builder] of [['glsl', W.GLSLNodeBuilder], ['wgsl', W.WGSLNodeBuilder]]) {
    for (const instanced of [false, true]) {
      const material = createOutlineNodeMaterial();
      mats.push(material);
      const mesh = instanced ? new W.InstancedMesh(new W.BoxGeometry(), material, 4) : new W.Mesh(new W.BoxGeometry(), material);
      const scene = new W.Scene();
      scene.add(mesh);
      built[`${name}${instanced ? '-instanced' : ''}`] = await buildNodeMesh(Builder, mesh, scene);
    }
  }
});

describe('the outline node material', () => {
  it('is drei\'s hull: back faces, its values under drei\'s uniform names, where the game finds and writes them', () => {
    const m = createOutlineNodeMaterial();
    expect(m.side).toBe(W.BackSide);
    // The feedback grammar, the dev bridge and the gauntlets' form tint find a hull by uniforms.thickness and write
    // uniforms.color.value.
    expect(Object.keys(m.uniforms).sort()).toEqual(['color', 'opacity', 'size', 'thickness']);
    expect(m.uniforms.color.value.isColor && m.uniforms.size.value.isVector2).toBe(true);
  });

  for (const key of ['glsl', 'glsl-instanced', 'wgsl', 'wgsl-instanced']) {
    it(`${key}: builds with nothing logged, and every outline reads its own thickness, buffer size, colour and opacity`, () => {
      expect(built[key].logged, built[key].logged.map((l) => l.join(': ')).join('\n')).toEqual([]);
      // Every outline shares the one program: what it draws must be the drawn outline's values, not the first one's.
      const a = createOutlineNodeMaterial();
      const b = createOutlineNodeMaterial();
      expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
      for (const [name, [, v]] of Object.entries(VALUES)) {
        if (v.isColor || v.isVector2) b.uniforms[name].value.copy(v); else b.uniforms[name].value = v;
        const read = referenceValue(built[key], `uniforms.${name}.value`, b);
        expect(read, `${name} is not read from the drawn outline`).toBe(b.uniforms[name].value);
      }
      expect(referenceValue(built[key], 'uniforms.thickness.value', a)).toBe(0.05);
    });
  }
});

const hullsIn = (scene) => {
  const out = [];
  scene.traverse((o) => { if (o.isMesh && o.material?.uniforms?.thickness) out.push(o); });
  return out;
};

describe('the outline component', () => {
  it('hangs a creased hull on the outlined mesh, with the props\' thickness and colour and the drawing buffer\'s size', async () => {
    const h = await mountR3F(
      <mesh><boxGeometry /><meshBasicMaterial /><NodeOutlines thickness={2.5} color="#1A1A1F" toneMapped={false} /></mesh>,
    );
    const [hull, ...rest] = hullsIn(h.three().scene);
    expect(rest).toEqual([]);
    const outlined = hull.parent.parent;
    expect(outlined.isMesh && !outlined.material.uniforms).toBe(true);
    expect(hull.material.isNodeMaterial).toBe(true);
    expect(hull.geometry, 'the hull must be on creased normals, not the mesh\'s own').not.toBe(outlined.geometry);
    expect(hull.geometry.attributes.normal.count).toBe(hull.geometry.attributes.position.count);
    const u = hull.material.uniforms;
    // The hull's thickness is in pixels of the drawing buffer, as drei's is.
    const buffer = h.three().gl.getDrawingBufferSize(new W.Vector2());
    expect(buffer.x * buffer.y).toBeGreaterThan(0);
    expect([u.thickness.value, u.color.value.getHexString(), u.size.value.toArray(), hull.material.toneMapped]).toEqual([2.5, '1a1a1f', buffer.toArray(), false]);
    const dispose = vi.spyOn(hull.material, 'dispose');
    await h.unmount();
    expect(dispose, 'the hull\'s material outlives the outline').toHaveBeenCalled();
  });

  it('on an instanced mesh the hull is instanced on the same matrices', async () => {
    const h = await mountR3F(<instancedMesh args={[null, null, 3]}><boxGeometry /><meshBasicMaterial /><NodeOutlines /></instancedMesh>);
    const [hull] = hullsIn(h.three().scene);
    const outlined = hull.parent.parent;
    expect(hull.isInstancedMesh && hull.count).toBe(3);
    expect(hull.instanceMatrix).toBe(outlined.instanceMatrix);
    await h.unmount();
  });

  // The node hull is drawn only in a canvas the WebGPU renderer draws: the title screen's diorama is a WebGL canvas that
  // stays up through the world build, and a WebGLRenderer cannot compile a node material (it threw on every frame).
  it('the game\'s <Outlines> draws the node hull only in a WebGPU canvas, once that renderer installs it', async () => {
    const dreiDefault = outlinesComponent();
    const mount = async (webgpu) => {
      const h = await mountR3F(<mesh><boxGeometry /><meshBasicMaterial /><Outlines thickness={2} /></mesh>, { webgpu });
      const [hull] = hullsIn(h.three().scene);
      const node = hull.material.isNodeMaterial === true;
      await h.unmount();
      return node;
    };
    expect([await mount(false), await mount(true)]).toEqual([false, false]);
    setOutlinesComponent(NodeOutlines);
    try {
      expect(await mount(true)).toBe(true);
      expect(await mount(false), 'a WebGL canvas would get a node hull it cannot compile').toBe(false);
    } finally {
      setOutlinesComponent(dreiDefault);
    }
  });
});
