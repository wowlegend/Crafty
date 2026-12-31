// what a white tree sheds, by moonlight, close by
export default async ({ THREE, scene, camera, tick }: any) => {
  const { AirLife } = await import(/* @vite-ignore */ '/src/render/airNode.ts') as any;
  scene.background = new THREE.Color('#14284a');
  const f = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2a5a78' })); f.position.y = 40; scene.add(f);
  const air = new AirLife(); scene.add(air.group);
  camera.position.set(0, 42, 0); camera.lookAt(0, 43, -10); camera.fov = 62; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const sky = { skyHorizon: new THREE.Color('#8fb4dd'), sunDir: [0.3, 0.6, -0.5], sunColor: new THREE.Color('#cfe0ff'), daylight: 0.4, motes: 0 };
  const go = (dt: number) => air.update({ eye: camera.position, ahead: new THREE.Vector2(0, -1), delta: dt, tier: 'high', sky, groundAt: () => 40, meadow: 0, leafy: 0, shed: { much: 1, colour: '#ffffff' }, lair: 0 });
  for (let i = 0; i < 20; i++) go(0.05);
  tick?.((dt: number) => go(dt));
};
