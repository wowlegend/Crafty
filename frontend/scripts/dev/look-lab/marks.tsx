export default async ({ THREE, scene, camera, day }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  day();
  const files = import.meta.glob('/src/render/models/landmark-*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
  const [{ loadPlace }, { createPlaceNodeMaterial }] = await Promise.all([at('/src/render/placeModels.ts'), at('/src/render/placeNodeMaterial.ts')]) as any;
  const kind = process.env.KIND!, far = +(process.env.FAR ?? 60), up = +(process.env.UP ?? 20), a = +(process.env.TURN ?? 0.5);
  const { near } = await loadPlace(files[`/src/render/models/landmark-${kind}.glb`]);
  const m = new THREE.Mesh(near, createPlaceNodeMaterial({ opens: true }));
  Object.assign(m.userData, { moss: '#7F9E45', mossAmount: 0.6, snow: 0, sand: 0, lit: 1 }); m.castShadow = m.receiveShadow = true;
  scene.add(m);
  console.warn('TRIS', kind, near.index.count / 3);
  camera.fov = 55; camera.updateProjectionMatrix();
  camera.position.set(Math.sin(a) * far, 1.8 + up * 0.3, Math.cos(a) * far); camera.lookAt(0, up, 0);
};
