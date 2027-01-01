// every small thing near, in rows, as large as by reach of arm
export default async ({ THREE, scene, camera, day }: any) => {
  const { coverModel } = await import(/* @vite-ignore */ '/src/render/coverModels.ts') as any;
  day?.(10);
  const names = (process.env.NAMES ?? '').split(','), cols = Number(process.env.COLS ?? 6), step = Number(process.env.STEP ?? 1.1);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  names.forEach((n: string, i: number) => {
    const both = coverModel(n), g = process.env.FAR ? both.far : both.near, b = new THREE.BufferGeometry();
    const size = g.position.length / 3, c = new Float32Array(size * 3), w = g.color.length / size;
    for (let k = 0; k < size; k++) for (let q = 0; q < 3; q++) c[k * 3 + q] = g.color[k * w + q];
    b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.position), 3)); b.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.normal), 3)); b.setAttribute('color', new THREE.BufferAttribute(c, 3)); b.setIndex(new THREE.BufferAttribute(new Uint32Array(g.index), 1));
    const o = new THREE.Mesh(b, m); o.castShadow = o.receiveShadow = true; o.position.set((i % cols - (cols - 1) / 2) * step, 0, (Math.floor(i / cols)) * step * 1.15); scene.add(o);
  });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#55663d', roughness: 1 })); f.receiveShadow = true; scene.add(f);
  const rows = Math.ceil(names.length / cols), mid = (rows - 1) / 2 * step * 1.15;
  camera.position.set(0, 7 * step, mid + 9 * step); camera.lookAt(0, 0.12, mid); camera.fov = Number(process.env.FOV ?? 26); camera.updateProjectionMatrix();
};
