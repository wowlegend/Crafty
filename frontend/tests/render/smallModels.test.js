import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { modelFile } from '../../src/render/smallModels.ts';
import { HUB_NPC_MODEL_URLS, MOB_MODEL_URLS, WARDEN_MODEL_URL } from '../../src/render/characterModels.ts';

it('a phone fetches the small file of whoever has one, a laptop the great', () => {
  for (const url of [...Object.values(HUB_NPC_MODEL_URLS), MOB_MODEL_URLS.zombie, MOB_MODEL_URLS.pig]) {
    expect(modelFile(url, false)).toBe(url);
    expect(modelFile(url, true)).toBe(url.replace('/models/', '/models/small/'));
  }
  expect(modelFile(WARDEN_MODEL_URL, true)).toBe(WARDEN_MODEL_URL);
});

const MODELS = new URL('../../src/render/models/', import.meta.url);
const read = (file) => { const b = readFileSync(new URL(file, MODELS)); return { size: b.length, json: JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) }; };
it('the small file is the same body, bones and materials, and smaller', () => {
  const small = import.meta.glob('../../src/render/models/small/*.glb', { query: '?url', import: 'default', eager: true });
  for (const file of Object.keys(small).map((f) => f.slice(f.lastIndexOf('/') + 1))) {
    const a = read(file), b = read(`small/${file}`);
    expect(b.size, file).toBeLessThan(a.size);
    for (const part of ['nodes', 'skins', 'materials', 'animations', 'textures']) expect(JSON.stringify(b.json[part]), `${file} ${part}: run scripts/art/small-models.py`).toBe(JSON.stringify(a.json[part]));
    expect(b.json.meshes.map((m) => [m.name, Object.keys(m.primitives[0].attributes)])).toEqual(a.json.meshes.map((m) => [m.name, Object.keys(m.primitives[0].attributes)]));
    const triangles = ({ json }, mesh) => json.accessors[json.meshes[mesh].primitives[0].indices].count / 3;
    expect(triangles(b, 0) / triangles(a, 0), `${file}: its near mesh`).toBeLessThan(0.95);
    expect(triangles(b, 0) / triangles(a, 0), `${file}: its near mesh`).toBeGreaterThan(0.39);
    expect(triangles(b, 1), `${file}: its far mesh`).toBe(triangles(a, 1));
  }
});
