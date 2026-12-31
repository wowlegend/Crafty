// Mara's anvil, that a giant weapon is struck on (ui/crates/GiantForging.tsx): src/ui/arms/anvil.webp, drawn over black and over white and cut out as
// ../portraits/make.py does it:  BEHIND=#000000 npm run draw -- scripts/art/forge/anvil.tsx --out black.png --size 1024x640

export default async ({ THREE, scene, camera }) => {
  scene.background = new THREE.Color(process.env.BEHIND || '#000000');
  const key = new THREE.DirectionalLight('#fff1d6', 3.4), rim = new THREE.DirectionalLight('#cfe4ff', 2.6), heat = new THREE.PointLight('#ffb060', 7, 6, 1.6);
  key.position.set(-3, 5, 6); rim.position.set(4, 3, -5); heat.position.set(0.1, 2.05, 0.9);
  scene.add(key, rim, heat, new THREE.HemisphereLight('#dcecff', '#7d6a58', 1.7));
  camera.fov = 16; camera.position.set(0.0, 2.35, 7.6); camera.lookAt(0.0, 0.86, 0); camera.updateProjectionMatrix();

  /** A picture of grain, `along` times as long one way as the other, from one colour to another, that meets itself at its edges. */
  const grain = (from, to, n, along, rough = null) => {
    const N = 256, a = new THREE.Color(from), b = new THREE.Color(to), data = new Uint8Array(N * N * 4), noise = [];
    for (let i = 0; i < n * n * along * 3; i++) noise.push(Math.abs(Math.sin(i * 127.1 + n) * 43758.5453) % 1);
    const at = (x, y, w, h, o) => { const fx = x * w, fy = y * h, x0 = Math.floor(fx), y0 = Math.floor(fy), s = (t) => t * t * (3 - 2 * t), v = (i, k) => noise[(((k % h + h) % h) * w + (i % w + w) % w + o) % noise.length], u = s(fx - x0), t = s(fy - y0); return (v(x0, y0) * (1 - u) + v(x0 + 1, y0) * u) * (1 - t) + (v(x0, y0 + 1) * (1 - u) + v(x0 + 1, y0 + 1) * u) * t; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = 0.55 * at(x / N, y / N, n * along, n, 0) + 0.3 * at(x / N, y / N, n * along * 2, n * 2, 7) + 0.15 * at(x / N, y / N, n * along * 4, n * 4, 31), c = a.clone().lerp(b, Math.min(1, Math.max(0, (k - 0.25) * 2))).convertLinearToSRGB();
      data.set(rough ? [0, 255 * (rough[0] + (rough[1] - rough[0]) * k), 255, 255] : [c.r * 255, c.g * 255, c.b * 255, 255], (y * N + x) * 4);
    }
    const map = new THREE.DataTexture(data, N, N); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8;
    if (!rough) map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true; return map;
  };
  const steel = new THREE.MeshStandardMaterial({ map: grain('#456089', '#5f7da8', 14, 1), roughnessMap: grain('#000', '#fff', 7, 1, [0.3, 0.62]), metalness: 0.7 });
  const face = new THREE.MeshStandardMaterial({ map: grain('#b4c4d8', '#dfe8f2', 40, 1), roughnessMap: grain('#000', '#fff', 9, 1, [0.18, 0.4]), metalness: 0.8 });
  const gold = new THREE.MeshStandardMaterial({ color: '#dc9f33', metalness: 0.85, roughness: 0.3 });
  const oak = new THREE.MeshStandardMaterial({ map: grain('#8a5528', '#c08a50', 4, 9), roughness: 0.75 });

  const slab = (pts, deep, material, y = 0, bevel = 0.03) => {
    const s = new THREE.Shape(); s.moveTo(...pts[0]);
    for (const q of pts.slice(1)) if (q.length === 2) s.lineTo(...q); else s.quadraticCurveTo(...q);
    const g = new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 18 });
    g.translate(0, y, -deep / 2);
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  };
  const anvil = new THREE.Group();
  // The body: a wide foot, a waist, the heel at the right.
  anvil.add(slab([[-0.62, 0], [0.62, 0], [0.62, 0.13], [0.34, 0.2, 0.3, 0.42], [0.34, 0.58, 0.86, 0.62], [0.86, 0.86], [-0.66, 0.86], [-0.66, 0.66], [-0.34, 0.58, -0.3, 0.42], [-0.34, 0.2, -0.62, 0.13]], 0.5, steel));
  anvil.add(slab([[-0.64, 0], [0.88, 0], [0.88, 0.075], [-0.64, 0.075]], 0.54, face, 0.875, 0.018));
  // The horn: a cone that rises a little, its top level with the step under the face.
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.2, 0.92, 40, 12), steel), at = horn.geometry.attributes.position;
  for (let i = 0; i < at.count; i++) { const k = (at.getY(i) + 0.46) / 0.92, r = Math.hypot(at.getX(i), at.getZ(i)); if (r > 1e-4) { const w = (0.2 * Math.sqrt(1 - k * 0.97)) / (0.2 + (0.022 - 0.2) * k); at.setX(i, at.getX(i) * w); at.setZ(i, at.getZ(i) * w); } at.setX(i, at.getX(i) + 0.08 * k * k); }
  horn.geometry.computeVertexNormals(); horn.rotation.z = Math.PI / 2; horn.position.set(-1.1, 0.72, 0); anvil.add(horn);
  // A gold band round the waist, and a rivet to each side of it: the village's own.
  anvil.add(slab([[-0.335, 0], [0.335, 0], [0.335, 0.05], [-0.335, 0.05]], 0.56, gold, 0.38, 0.016));
  for (const x of [-0.47, 0.47]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 12), gold); b.position.set(x, 0.075, 0.285); b.scale.z = 0.6; anvil.add(b); }
  anvil.position.y = 0.62;
  // The stump it stands on, in two iron hoops.
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.95, 1.1, 56, 24), oak), bark = stump.geometry.attributes.position;
  for (let i = 0; i < bark.count; i++) { const a = Math.atan2(bark.getZ(i), bark.getX(i)), k = 1 + 0.018 * Math.sin(a * 23) + 0.014 * Math.sin(a * 9 + 1); bark.setX(i, bark.getX(i) * k); bark.setZ(i, bark.getZ(i) * k); }
  stump.geometry.computeVertexNormals(); stump.position.y = 0.06;
  const hoop = (y, r) => { const h = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.008, 0.12, 64, 1, true), steel); h.position.y = y; h.material.side = THREE.DoubleSide; return h; };
  const all = new THREE.Group(); all.add(anvil, stump, hoop(0.42, 0.905), hoop(-0.12, 0.955)); all.rotation.y = -0.34; all.position.y = -0.1;
  all.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = key.shadow.camera.bottom = -3; key.shadow.camera.right = key.shadow.camera.top = 3; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  scene.add(all);
};
