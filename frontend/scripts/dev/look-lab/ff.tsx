// a wood's fireflies by themselves: T seconds, WHO far
export default async ({ THREE, scene, camera }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p), E = process.env;
  const { makeFireflies } = await at('/src/render/fireflyLook.ts') as any;
  scene.background = new THREE.Color('#0a1424');
  const f = new THREE.Mesh(new THREE.PlaneGeometry(190, 190).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2d4a3a', roughness: 1 })); scene.add(f, new THREE.HemisphereLight('#bcd4f5', '#6b7a4a', 0.4));
  const ff = makeFireflies(1000), a = ff.places.array; let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1000; i++) { a[i * 4] = (r() - 0.5) * 100; a[i * 4 + 1] = 0; a[i * 4 + 2] = -r() * 70; a[i * 4 + 3] = r(); }
  ff.places.needsUpdate = true; ff.time.value = +(E.T ?? 2.3); ff.bright.value = 1.5; ff.reach.value = 72; ff.hero.set(0, 0, 0, 0); ff.mesh.visible = true; scene.add(ff.mesh);
  camera.position.set(0, 1.9, 6); camera.lookAt(0, 2.5, -20); camera.fov = 60; camera.updateProjectionMatrix();
};
