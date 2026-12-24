import { useFrame } from '@react-three/fiber';
import base from '/tmp/draw/vista2.tsx';
(globalThis as any).__thickGrass = true;
let n = 0;
function Count({ map }: any) {
  useFrame(({ scene }: any) => { const m: any = scene.getObjectByName('sward');
    if (process.env.NOFL) { const t = map.textures.bloom; t.image.data.fill(0); t.needsUpdate = true; }
    if (!m || ++n % 6) return; const s = m.userData.sward, kit = s.kit; if (!kit) return; const d = kit.device, out = d.createBuffer({ size: 256, usage: 9 }), e = d.createCommandEncoder();
    kit.fields.forEach((f: any, i: number) => { e.copyBufferToBuffer(f.b.args, 0, out, i * 128, f.draws.length * 20); e.copyBufferToBuffer(f.b.near, 0, out, i * 128 + 112, 16); }); d.queue.submit([e.finish()]);
    out.mapAsync(1).then(() => { const a = new Uint32Array(out.getMappedRange()), of = (o: number, n: number) => [...Array(n)].map((_, i) => (a[o + i * 5 + 1] * .256).toFixed(1)).join('k ') + 'k'; console.log('COUNT', n, s.target.width, s.target.height, 'blades by level', of(0, 5), 'tufts', a[28], '| leaves', of(32, 4), 'twigs', a[60]); }); });
  return null;
}
export default async (kit: any) => { const map = (await import(/* @vite-ignore */ '/src/render/coverMap.ts' as string) as any).coverMap, w = await base(kit); return <>{w}<Count map={map} /></>; };
