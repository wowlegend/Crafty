// The page half of animate.mjs, bundled beside UniMate's own packages.
import { createUniMateConsumer, requestUniMateDevice } from '@kaminos/unimate-webgpu';
import { createWebGpuForegroundService, createWebGpuInferenceSession } from '@kaminos/webgpu-inference-kit/core';

const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
let ready;
async function start() {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no WebGPU adapter');
  console.log(`adapter ${adapter.info?.vendor} ${adapter.info?.architecture} largest buffer ${adapter.limits.maxBufferSize}`);
  const device = await requestUniMateDevice(adapter);
  const session = await createWebGpuInferenceSession({ sessionId: 'lab', device, adapterName: 'browser' });
  const foreground = createWebGpuForegroundService({ routeId: 'lab', device });
  return createUniMateConsumer({ device, session, beginRun: (id, options) => foreground.beginRun(id, options) });
}
window.animate = async ({ b64, skeleton, name, prompt, seed, restRotation }) => {
  const model = await (ready ??= start());
  const asset = skeleton ? { skeleton } : { bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), name, restRotation };
  let stage = '';
  const r = await model.run({ asset, prompt, seed, onProgress: (s) => { if (s.stage !== stage) { stage = s.stage; console.log(`${name}: ${stage} ${typeof s.detail === 'string' ? s.detail : ''}`); } } });
  return { glb: toB64(new Uint8Array(r.glb)), labels: r.rig?.labels ?? null, report: { evaluations: r.report.evaluations, wallMs: r.report.wallMs } };
};
