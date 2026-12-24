// three/webgpu and three/tsl as the build ships them (vite.config.js plainPoints), for a test that asks what a call allocates: vitest hands node the
// package as it was published. The copy's core is the package's own, so its classes are the same ones.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { plainPoints } from '../../vite.config.js';

const BUILD = new URL('../../node_modules/three/build/', import.meta.url);
const CORE = `'${new URL('three.core.js', BUILD).href}'`;
let copy = null;
function made() {
  const files = ['three.nodes.js', 'three.webgpu.js', 'three.tsl.js'].map((f) => {
    const code = readFileSync(new URL(f, BUILD), 'utf8').replaceAll("'./three.core.js'", CORE);
    return [f, f === 'three.nodes.js' ? plainPoints(code) : code];
  });
  const hash = createHash('sha256');
  for (const [, code] of files) hash.update(code);
  const to = join(tmpdir(), `crafty-three-${hash.digest('hex').slice(0, 16)}`);
  if (existsSync(to)) return to;
  const own = mkdtempSync(join(tmpdir(), 'crafty-three-'));
  for (const [f, code] of [...files, ['package.json', '{"type":"module"}']]) writeFileSync(join(own, f), code);
  try { renameSync(own, to); } catch { rmSync(own, { recursive: true, force: true }); } // another file's worker was first
  return to;
}
const from = (file) => import(/* @vite-ignore */ `file://${join(copy ??= made(), file)}`);
export const webgpu = () => from('three.webgpu.js');
export const tsl = () => from('three.tsl.js');
