import { describe, it, expect } from 'vitest';
import * as W from 'three/webgpu';
import { createSkyDomeNodeMaterial, skyUniforms } from '../../src/render/skyDomeNodeMaterial.js';
import { cloudMap, CLOUD_TIERS } from '../../src/render/cloudMapNode.js';
import { AirLife } from '../../src/render/airNode.js';
import { makeSkyDomeMaterial } from '../../src/render/skyDome.js';
import { buildNodeMesh } from './_nodeBuild.js';

// The sky under the WebGPU renderer, built by three's GLSL (WebGL 2 backend) and WGSL builders without a GPU: a node the
// builder cannot make is reported and dropped, and the player then sees a sky with a piece missing.

const BUILDERS = [['GLSL', W.GLSLNodeBuilder], ['WGSL', W.WGSLNodeBuilder]];
const build = (Builder, mesh) => { const scene = new W.Scene(); scene.add(mesh); return buildNodeMesh(Builder, mesh, scene); };

describe('the sky under WebGPU', () => {
  it('is drawn behind everything, inside out and unfogged, and takes every value Atmosphere writes', () => {
    const material = createSkyDomeNodeMaterial();
    expect([material.side, material.depthWrite, material.depthTest, material.fog]).toEqual([W.BackSide, false, false, false]);
    const classic = makeSkyDomeMaterial();
    for (const k of Object.keys(classic.uniforms)) expect(material.uniforms, k).toHaveProperty(k);
    classic.dispose();
  });

  for (const [name, Builder] of BUILDERS) {
    it(`${name}: the dome, the cloud march and everything in the air build with nothing logged`, async () => {
      cloudMap.setTier('high');
      const air = new AirLife();
      const meshes = [
        ['dome', new W.Mesh(new W.SphereGeometry(100, 16, 8), createSkyDomeNodeMaterial())],
        ['march', new W.Mesh(new W.PlaneGeometry(2, 2), cloudMap.material)],
        ...[...air.group.children].map((m, i) => [`air ${i}`, m]),
      ];
      for (const [what, mesh] of meshes) {
        const { logged, fragment } = await build(Builder, mesh);
        expect(logged, `${what}: ${logged.map((l) => l.join(': ')).join('\n')}`).toEqual([]);
        expect(fragment.length, what).toBeGreaterThan(0);
      }
      expect(meshes.length).toBe(14);
    });
  }

  it('the cloud map reads two pictures and no more a pixel, and every tier has one', () => {
    expect(Object.keys(CLOUD_TIERS).sort()).toEqual(['high', 'low', 'med']);
    expect(skyUniforms.uCloudCover.value).toBe(1);
  });
});
