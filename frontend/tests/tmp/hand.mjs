/* eslint-disable */
// Once only: what a write of one layer costs in Safari when it is given the whole array, and when it is given the layer.
import { createServer } from 'node:http'; import { spawn, execSync } from 'node:child_process';
const html = `<title>wait</title><script type=module>
try { const a = await navigator.gpu.requestAdapter(), d = await a.requestDevice(), out = [];
const side = 512, layers = 13, all = new Uint8Array(side * side * 4 * layers).fill(7), one = side * side * 4;
const t = d.createTexture({ size: [side, side, layers], format: 'rgba8unorm', usage: 6 });
const m = (d) => new Promise((r) => setTimeout(r, d));
for (let round = 0; round < 4; round++) for (const how of ['whole', 'part']) { await m(400); const t0 = performance.now(); let most = 0;
 for (let i = 0; i < 52; i++) { const l = i % layers, w = performance.now();
  if (how === 'whole') d.queue.writeTexture({ texture: t, origin: [0, 0, l] }, all, { offset: l * one, bytesPerRow: side * 4, rowsPerImage: side }, [side, side]);
  else d.queue.writeTexture({ texture: t, origin: [0, 0, l] }, new Uint8Array(all.buffer, l * one, one), { bytesPerRow: side * 4, rowsPerImage: side }, [side, side]);
  most = Math.max(most, performance.now() - w); }
 const js = performance.now() - t0; await d.queue.onSubmittedWorkDone(); out.push(how + ' js ' + js.toFixed(0) + ' done ' + (performance.now() - t0).toFixed(0) + ' most ' + most.toFixed(0)); }
await fetch('/say', { method: 'POST', body: navigator.userAgent + '\\n' + out.join('\\n') }); } catch (e) { await fetch('/say', { method: 'POST', body: 'failed: ' + e }); }
</script>`;
let said; const answer = new Promise((r) => { said = r; });
const server = createServer((q, r) => { if (q.url === '/say') { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => { r.end(); said(b); }); } else r.setHeader('content-type', 'text/html').end(html); }).listen(8123);
const driver = spawn('safaridriver', ['-p', '8124'], { stdio: 'inherit' });
let peak = 0; const watch = setInterval(() => { try { const kb = execSync("ps -axo rss,comm | grep -i 'WebKit.GPU\\|WebContent' | awk '{s+=$1} END {print s}'").toString(); peak = Math.max(peak, +kb); } catch { /* none yet */ } }, 200);
try {
  await new Promise((r) => { setTimeout(r, 2500); });
  const post = (path, body) => fetch(`http://127.0.0.1:8124${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  const s = await post('/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } }), id = s.value?.sessionId;
  console.log('session', id ? 'yes' : JSON.stringify(s));
  void post(`/session/${id}/url`, { url: 'http://localhost:8123/' });
  console.log(await Promise.race([answer, new Promise((r) => { setTimeout(() => r('no answer'), 60000); })]), `\npeak ${Math.round(peak / 1024)} MB`);
  await fetch(`http://127.0.0.1:8124/session/${id}`, { method: 'DELETE' });
} finally { clearInterval(watch); driver.kill(); server.close(); }
process.exit(0);
