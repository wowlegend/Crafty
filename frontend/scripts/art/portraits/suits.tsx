// The bag's pictures of the suits off the lords (src/game/sets.ts), each piece with nobody in it, before black and before white, which tells how much of it each point is:
//   for BG in black white; do BG=$BG npm run draw -- scripts/art/portraits/suits.tsx --size 2048x1536 --out $BG.png; done; python3 scripts/art/portraits/suits.py black.png white.png
// Each is then src/ui/arms/<its name>.webp.
import * as THREE from 'three';
import { loadCharacterModel } from '/src/render/characterModels.ts';
import { getItemSlot } from '/src/game/equipment.ts';
import { SETS } from '/src/game/sets.ts';
import { partOf } from '/src/render/armour.ts';

/** How each place is turned to be looked at. */
const TURN = { head: 0.5, chest: 0.42, boots: 0.7, offhand: -1.05 };
export default async ({ scene, camera }) => {
  scene.background = new THREE.Color(process.env.BG ?? 'black');
  const key = new THREE.DirectionalLight('#fff0d8', 3.6), rim = new THREE.DirectionalLight('#cfe0ff', 2.2);
  key.position.set(-3, 3.4, 3.4); rim.position.set(3, 3, -4);
  scene.add(key, rim, new THREE.HemisphereLight('#e2efff', '#b8aa90', 2.2));
  const far = 12;
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(1.5 / far)); camera.aspect = 4 / 3; camera.position.set(0, 1.6, far); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  const out = [];
  for (const [row, [id, items]] of Object.entries(SETS).entries()) {
    const { gltf } = await loadCharacterModel(`/src/render/models/armour-${id}.glb`);
    gltf.scene.updateMatrixWorld(true);
    let skin; gltf.scene.traverse((o) => { if (!skin && o.isSkinnedMesh && !/-far$/.test(o.name)) skin = o; });
    const parts = skin.skeleton.bones.map((b) => partOf(b.name)), J = skin.geometry.getAttribute('skinIndex'), index = skin.geometry.index.array, near = skin.geometry.userData.ranges?.near ?? [0, index.length];
    for (const [col, item] of items.entries()) {
      const slot = getItemSlot(item), g = new THREE.BufferGeometry(), p = [], n = [], uv = [], c4 = [], v = new THREE.Vector3();
      const N = skin.geometry.getAttribute('normal'), U = skin.geometry.getAttribute('uv'), C = skin.geometry.getAttribute('color');
      for (let i = near[0]; i < near[0] + near[1]; i += 3) {
        if (parts[J.getX(index[i])] !== slot) continue;
        for (let k = 0; k < 3; k++) { const c = index[i + k]; skin.getVertexPosition(c, v); p.push(v.x, v.y, v.z); n.push(N.getX(c), N.getY(c), N.getZ(c)); uv.push(U.getX(c), U.getY(c)); if (C) c4.push(C.getX(c), C.getY(c), C.getZ(c)); }
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      if (C) g.setAttribute('color', new THREE.Float32BufferAttribute(c4, 3));
      g.center(); g.rotateY(TURN[slot]); g.rotateX(0.12); g.center(); g.computeBoundingBox();
      const s = g.boundingBox.getSize(new THREE.Vector3()), k = 0.93 / Math.max(s.x, s.y), m = skin.material.clone();
      m.vertexColors = !!C;
      m.emissiveIntensity = 0.5 / Math.max(0.05, Number(gltf.scene.userData.glow) || 1);
      out.push(<mesh key={item} geometry={g} material={m} scale={k} position={[col - 1.5, 1 - row, 0]} frustumCulled={false} />);
    }
  }
  return <>{out}</>;
};
