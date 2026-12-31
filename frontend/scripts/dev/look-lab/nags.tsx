// the beasts of a herd by themselves, close by: BREED, gaits across, FROM the side (0), behind (1)
export default async ({ THREE, scene, camera }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p), E = process.env;
  const [{ herdGeometry }, { beastBuffer, COAT, createHerdMaterial }, { BREEDS }] = await Promise.all(['/src/render/herdShape.ts', '/src/render/herdMaterial.ts', '/src/world/herds.ts'].map(at)) as any;
  scene.background = new THREE.Color('#8fb8e6');
  const f = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#5d8a3a', roughness: 1 })); f.receiveShadow = true; scene.add(f);
  const sun = new THREE.DirectionalLight('#fff2dc', 3.2); sun.position.set(-6, 9, 7); sun.castShadow = true; sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.002; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6 }); scene.add(sun, new THREE.HemisphereLight('#bcd4f5', '#6b7a4a', 1.5));
  const breed = E.BREED ?? 'horse', shape = herdGeometry(breed, E.FAR ? false : true), mesh = new THREE.Mesh(shape, createHerdMaterial()); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const list = beastBuffer(shape, 12), c = new THREE.Color(), rows: number[][] = [];
  const yaw = +(E.YAW ?? 1.57), each: [number, number, number][] = [[0.1, 1, 0], [0.42, 1, 0], [0.75, 1, 0], [0.3, -1, 1], [0.1, 0, 0]];
  each.forEach(([phase, gait, graze], i) => { c.set(BREEDS[breed].coats[(i + +(E.C ?? 0)) % BREEDS[breed].coats.length]); const a = [(i - 2) * 2.9, 0, 0, yaw, phase, gait, graze, 0.13 + i * 0.19], b = [0, 0, 0, 1]; rows.push([...a, ...b, ...a, c.r, c.g, c.b, COAT[breed]]); });
  (list.array as Float32Array).set(rows.flat()); list.needsUpdate = true; shape.instanceCount = rows.length; scene.add(mesh);
  camera.position.set(0, 1.9, +(E.D ?? 9)); camera.lookAt(0, 1.05, 0); camera.fov = +(E.FOV ?? 40); camera.updateProjectionMatrix();
};
