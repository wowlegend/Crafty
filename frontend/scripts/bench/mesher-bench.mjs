// How long the greedy mesher takes per chunk, over 144 chunks of the fixture terrain (tests/gates/_terrainFixture.js:
// the real heightfield and biomes, without caves, trees or water, so a real chunk costs somewhat more).
// Run from frontend/: node scripts/bench/mesher-bench.mjs [other-mesher.js]
// Given another copy of the mesher (for instance `git show main:frontend/src/world/mesher.js > /tmp/m.js`, which needs
// its two imports pointed back at src/world/), it times both, interleaved, and says whether their output matches.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateMesh } from '../../src/world/mesher.js';
import { realChunk } from '../../tests/gates/_terrainFixture.js';

const fixtures = [];
for (let cx = -6; cx < 6; cx++) for (let cz = -6; cz < 6; cz++) {
  const { blocks, biomeIds } = realChunk(cx, cz);
  fixtures.push([cx, cz, blocks, biomeIds]);
}

const other = process.argv[2] ? (await import(pathToFileURL(resolve(process.argv[2])).href)).generateMesh : null;
const KEYS = ['positions', 'normals', 'colors', 'uvs', 'indices', 'ao'];
const same = (a, b) => KEYS.every((k) => a[k].constructor === b[k].constructor && a[k].length === b[k].length && a[k].every((x, i) => Object.is(x, b[k][i])));

let quads = 0;
for (const f of fixtures) quads += generateMesh(...f).indices.length / 6;
console.log(`${fixtures.length} chunks, ${quads} quads, ${(quads / fixtures.length).toFixed(0)} a chunk`);
if (other) {
  const diff = fixtures.filter((f) => !same(generateMesh(...f), other(...f))).length;
  console.log(diff ? `output DIFFERS on ${diff} of ${fixtures.length} chunks` : 'output identical on every chunk');
}

const msPerChunk = (mesh) => {
  const t = performance.now();
  for (let r = 0; r < 3; r++) for (const f of fixtures) mesh(...f);
  return (performance.now() - t) / (3 * fixtures.length);
};
for (const f of fixtures) { generateMesh(...f); other?.(...f); } // warm the JIT
for (let round = 1; round <= 3; round++) {
  const line = [`round ${round}: this ${msPerChunk(generateMesh).toFixed(2)} ms/chunk`];
  if (other) line.push(`other ${msPerChunk(other).toFixed(2)} ms/chunk`);
  console.log(line.join('   '));
}
