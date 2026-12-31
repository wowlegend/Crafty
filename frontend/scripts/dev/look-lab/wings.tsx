// what a white tree sheds, by moonlight, close by
export default async ({ THREE, scene, camera, tick }: any) => {
  const { AirLife } = await import(/* @vite-ignore */ '/src/render/airNode.ts') as any;
  scene.background = new THREE.Color('#6fa7d8');
  const f = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4f8a35' })); f.position.y = 40; scene.add(f);
  const c = await import(/* @vite-ignore */ '/src/render/countryAir.ts') as any; Object.assign(c.countryNow, { wings: 1 });
  const air = new AirLife(); scene.add(air.group);
  camera.position.set(0, 42, 0); camera.lookAt(-0.6, 41.6, -5); camera.fov = 16; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const sky = { skyHorizon: new THREE.Color('#8fb4dd'), sunDir: [0.3, 0.6, 0.5], sunColor: new THREE.Color('#fff0d0'), daylight: 1, motes: 0 };
  const go = (dt: number) => air.update({ eye: camera.position, ahead: new THREE.Vector2(0, -1), delta: dt, tier: 'high', sky, groundAt: () => 40, meadow: 0, leafy: 0, shed: { much: 0, colour: '#ffffff' }, lair: 0 });
  for (let i = 0; i < +(process.env.N ?? 20); i++) go(0.05);
  tick?.((dt: number) => go(dt));
};
