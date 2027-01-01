// What the card is asked for in one picture, by pass and program: triangles, and for what is drawn by the card's own lists those too.
import base from './eye.tsx';
import { createElement as h, Fragment } from 'react';
const G = globalThis as any, sizes = new WeakMap<object, string>(), state: any = { on: false, passes: [], rows: new Map<string, number[]>(), later: [] as [string, any, number, boolean][] };
const wrap = (proto: any, name: string, make: (own: any) => any) => { if (!proto?.[name]) return; const own = proto[name]; proto[name] = make(own); };
function patch() {
  if (G.__counted) return; G.__counted = true;
  wrap(G.GPUDevice?.prototype, 'createBuffer', (own) => function (this: any, d: any) { return own.call(this, d.usage & 0x100 ? { ...d, usage: d.usage | 0x4 } : d); });
  wrap(G.GPUTexture?.prototype, 'createView', (own) => function (this: any, d: any) { const v = own.call(this, d); sizes.set(v, `${this.width >> (d?.baseMipLevel ?? 0)}x${this.height >> (d?.baseMipLevel ?? 0)}`); return v; });
  const pass = new WeakMap<object, string>(), pipe = new WeakMap<object, string>(), kept = new WeakMap<object, [string, number, number, any?, number?, boolean?][]>();
  const add = (where: string, what: string, tris: number, n: number) => { const k = `${where} | ${what}`, r = state.rows.get(k) ?? [0, 0]; r[0] += tris; r[1] += n; state.rows.set(k, r); };
  wrap(G.GPUCommandEncoder?.prototype, 'beginRenderPass', (own) => function (this: any, d: any) { const p = own.call(this, d), to = [...(d.colorAttachments ?? [])].filter(Boolean); state.passes ??= []; const v = to[0]?.view ?? d.depthStencilAttachment?.view; const nm = `p${state.passes.length} ${d.label || ''}${to.length}c ${sizes.get(v) ?? ''} ${to[0]?.loadOp ?? ''}/${d.depthStencilAttachment ? `z${d.depthStencilAttachment.depthLoadOp ?? 'r'}` : ''}`; state.passes.push(nm); pass.set(p, nm); return p; });
  wrap(G.GPUDevice?.prototype, 'createRenderBundleEncoder', (own) => function (this: any, d: any) { const p = own.call(this, d); kept.set(p, []); return p; });
  for (const proto of [G.GPURenderPassEncoder?.prototype, G.GPURenderBundleEncoder?.prototype]) {
    wrap(proto, 'setPipeline', (own) => function (this: any, p: any) { pipe.set(this, p.label || '?'); return own.call(this, p); });
    const note = (me: any, tris: number, n: number, buffer?: any, offset?: number, indexed?: boolean) => {
      const list = kept.get(me), what = `${pipe.get(me) ?? '?'} ${state.cur ?? ''}`;
      if (list) { list.push([what, tris, n, buffer, offset, indexed]); return; }
      if (!state.on) return;
      const where = pass.get(me) ?? '?';
      if (buffer) state.later.push([`${where} | ${what}${/sward/.test(where) ? ` lod ${state.later.filter(([k]) => /sward/.test(k)).length}` : ''}`, buffer, offset!, indexed!]); else add(where, what, tris, n);
    };
    wrap(proto, 'draw', (own) => function (this: any, v: number, i = 1, ...r: any[]) { note(this, v / 3 * i, 1); return own.call(this, v, i, ...r); });
    wrap(proto, 'drawIndexed', (own) => function (this: any, v: number, i = 1, ...r: any[]) { note(this, v / 3 * i, 1); return own.call(this, v, i, ...r); });
    wrap(proto, 'drawIndirect', (own) => function (this: any, b: any, o: number) { note(this, 0, 1, b, o, false); return own.call(this, b, o); });
    wrap(proto, 'drawIndexedIndirect', (own) => function (this: any, b: any, o: number) { note(this, 0, 1, b, o, true); return own.call(this, b, o); });
  }
  wrap(G.GPURenderBundleEncoder?.prototype, 'finish', (own) => function (this: any, ...r: any[]) { const b = own.apply(this, r); kept.set(b, kept.get(this)!); return b; });
  wrap(G.GPURenderPassEncoder?.prototype, 'executeBundles', (own) => function (this: any, l: any[]) { if (state.on) for (const b of l) for (const [what, tris, n, buffer, offset, indexed] of kept.get(b) ?? []) { const where = pass.get(this) ?? '?'; if (buffer) state.later.push([`${where} | ${what}`, buffer, offset!, indexed!]); else add(where, what, tris, n); } return own.call(this, l); });
}
patch();
export default async (kit: any) => {
  patch();
  const fiber = await import('@react-three/fiber' as string) as any;
  let n = 0;
  const Say = () => {
    fiber.useFrame(({ gl }: any) => {
      if (!state.hooked) { state.hooked = true; const inner = gl._renderObjectDirect; gl._renderObjectDirect = function (o: any, m: any, ...r: any[]) { state.cur = o.name || o.parent?.name || o.type; try { return inner.call(this, o, m, ...r); } finally { state.cur = ''; } }; }
      const full = state.rows.size + state.later.length > 12;
      if (full) n++;
      state.on = true;
      if (!full || n !== Number(process.env.AT ?? 6)) { state.rows.clear(); state.later.length = 0; state.passes.length = 0; return; }
      console.log('COVER ' + JSON.stringify((globalThis as any).__cov ?? {}));
      console.log('PASSES', state.passes.join(' ; '));
      const device = gl.backend.device, later = state.later.splice(0), got = new Map(state.rows), out = device.createBuffer({ size: Math.max(20, later.length * 20), usage: 0x1 | 0x8 }), enc = device.createCommandEncoder();
      const ok = later.map(([, b, o, indexed], i) => { try { enc.copyBufferToBuffer(b, o, out, i * 20, indexed ? 20 : 16); return true; } catch { return false; } });
      device.queue.submit([enc.finish()]);
      void out.mapAsync(1).then(() => {
        const u = new Uint32Array(out.getMappedRange());
        state.rows.clear(); later.forEach(([k], i) => { const r = got.get(k) ?? [0, 0]; if (ok[i]) { r[0] += u[i * 5]! / 3 * u[i * 5 + 1]!; } r[1]++; got.set(k, r); });
        const rows = [...got].sort((a, b) => b[1][0] - a[1][0]), by = new Map<string, number>();
        for (const [k, [t]] of rows) { const w = k.split(' | ')[0]!; by.set(w, (by.get(w) ?? 0) + t); }
        console.log('COUNT all', Math.round(rows.reduce((s, r) => s + r[1][0], 0)), [...by].map(([k, v]) => `${k}=${Math.round(v)}`).join(' '));
        for (const [k, [t, d]] of rows.slice(0, 60)) console.log('COUNT', Math.round(t), d, k);
      });
    }, 999);
    return null;
  };
  return h(Fragment, null, await base(kit), h(Say));
};
