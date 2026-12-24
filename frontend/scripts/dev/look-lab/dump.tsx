import { useFrame } from '@react-three/fiber';
import base from '/tmp/draw/vista2.tsx';
import { writeFileSync } from 'node:fs';
let n = 0;
function Dump() { useFrame(({ scene, camera, gl }: any) => { if (++n !== 12) return; const want = new Set((process.env.WANT ?? 'terrain,far land').split(',')); scene.traverse((o: any) => { const m = [o.material].flat()[0]; if (!m || !want.has(m.name) || !o.visible) return; want.delete(m.name); gl.debug.getShaderAsync(scene, camera, o).then((s: any) => { writeFileSync(`/tmp/isle/${m.name.replace(/ /g, '-')}.wgsl`, s.fragmentShader); console.log('DUMPED', m.name, o.receiveShadow, s.fragmentShader.length); }); }); }); return null; }
export default async (kit: any) => { const w = await base(kit); return <>{w}<Dump /></>; };
