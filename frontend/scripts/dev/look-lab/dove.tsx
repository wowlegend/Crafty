import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
export default async ({ day, camera }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  day(+(process.env.HOUR ?? 9));
  const [{ nearBird }, { flockMaterial, lightBirds }, { KINDS }] = await Promise.all(['/src/render/birdShape.ts', '/src/render/birdLook.ts', '/src/world/birds.ts'].map(at)) as any;
  const Y = 40, g = nearBird(), who = (process.env.WHO ?? 'dove,dove,dove,lark,finch,parrot,gull,egret').split(','), n = who.length, c = new THREE.Color();
  const L = Object.fromEntries(['home', 'off', 'look', 'tip'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); g.setAttribute(k, a); return [k, a]; })) as any;
  const gap = +(process.env.GAP ?? 0.55), fly = process.env.FLY ? process.env.FLY.split(',').map(Number) : [];
  who.forEach((k, i) => { const K = KINDS[k]; L.home.setXYZW(i, (i % 4 - 1.5) * gap, Y, Math.floor(i / 4) * -gap, (i * 0.377 + +(process.env.SEED ?? 0.13)) % 0.999); L.off.setXYZW(i, fly[i] ? 20 - fly[i]! : 1e8, 1, 0.2, 13);
    c.set(K.back); L.look.setXYZW(i, c.r, c.g, c.b, K.span); c.set(K.tip); L.tip.setXYZW(i, c.r, c.g, c.b, 1); });
  g.instanceCount = n;
  const f = flockMaterial(), t = +(process.env.T ?? 20);
  const far = +(process.env.DIST ?? 1.9);
  camera.fov = +(process.env.FOV ?? 40); camera.near = 0.05; camera.position.set(+(process.env.CX ?? 0.3), Y + +(process.env.CY ?? 0.7), far); camera.lookAt(+(process.env.LX ?? 0), Y + +(process.env.LY ?? 0.08), -0.25); camera.updateProjectionMatrix();
  const Go = () => { useFrame(() => { f.uniforms.uTime.value = t; lightBirds(f.uniforms); }); return null; };
  return <><mesh position={[0, Y - 0.005, 0]} rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[12, 12]} /><meshStandardMaterial color="#6b6a66" roughness={0.95} /></mesh><mesh geometry={g} material={f.material} frustumCulled={false} /><Go /></>;
};
