// the Wanderer by itself, at rest: EYE x,y,z LOOK x,y,z
export default async ({ THREE, scene, camera, day }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p), E = process.env;
  day();
  const { sculpt } = await at('/src/render/wanderer/sculpt.ts') as any, { makeWandererBody } = await at('/src/render/wanderer/look.ts') as any;
  const S = sculpt(+(E.CELL ?? 1)), b = makeWandererBody(S);
  const J: any = { chest: [0, 38, 8], pelvis: [0, 27, -13], head: [0, 40, 27], upperL: [19, 39, 11], foreL: [20, 22, 9], fistL: [20, 8.5, 13], thighL: [8.5, 23, -14], shinL: [8.5, 14.5, -11], footL: [8.5, 5.4, -13] };
  const names = ['chest', 'pelvis', 'head', 'upperL', 'upperR', 'foreL', 'foreR', 'fistL', 'fistR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
  names.forEach((n, i) => { const j = J[n.replace(/R$/, 'L')], m = n.endsWith('R') ? -1 : 1; b.now[i].makeTranslation(j[0] * m, j[1], j[2]); b.was[i].copy(b.now[i]); });
  if (E.DARK) b.dark.value = +E.DARK;
  scene.add(b.mesh);
  if (!E.BARE) {
    const { garden } = await at('/src/render/wanderer/garden.ts') as any, { TreeNodeMaterial } = await at('/src/render/trees/treeNodeMaterial.ts') as any, { foliageLayers, foliageTextures } = await at('/src/render/trees/foliage.ts') as any;
    const m = new TreeNodeMaterial(foliageTextures(await foliageLayers(), 'high'));
    const { turf } = await at('/src/render/wanderer/turf.ts') as any;
    for (const [bone, what] of [['chest', 'g'], ['pelvis', 'g'], ['head', 'g'], ...(E.TURF ? [['chest', 't'], ['pelvis', 't']] : [])] as any) {
      const { place, look, index } = what === 't' ? turf(bone, S) : garden(bone, +(E.LV ?? 1), S), g = new THREE.InstancedBufferGeometry(), p = new THREE.InterleavedBuffer(place, 5), l = new THREE.InterleavedBuffer(look, 16);
      console.log(bone, index.length / 3, 'triangles');
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(p, 3, 0)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(p, 2, 3));
      ['facing', 'tint', 'sway', 'skin'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(l, 4, i * 4, true)));
      for (const [n, own] of [['treeAt', [0, 0, 0, 1]], ['treeTurn', [1, 0, 0, 0]], ['treeLook', [0, 1, 0.37, 1]]] as any) g.setAttribute(n, new THREE.InstancedBufferAttribute(Float32Array.from(own), 4));
      g.setIndex(new THREE.BufferAttribute(index, 1)); g.instanceCount = 1;
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.matrix.copy(b.now[names.indexOf(bone)]); mesh.receiveShadow = true; scene.add(mesh);
    }
  }
  const f = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5d8a34', roughness: 1 })); f.receiveShadow = true; scene.add(f);
  const e = (E.EYE ?? '-34,14,78').split(',').map(Number), l = (E.LOOK ?? '0,30,0').split(',').map(Number);
  camera.position.set(...e); camera.lookAt(...l); camera.fov = 50; camera.near = 0.3; camera.far = 2000; camera.updateProjectionMatrix();
};
