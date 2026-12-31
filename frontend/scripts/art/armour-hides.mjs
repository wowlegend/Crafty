// armour-hides.mjs: which triangles of each hero lie under each piece of armour, so that the game leaves them out: no sleeve comes through a
// shoulder plate as an arm goes up, no hair through a helm, and what nobody sees is not drawn. Run after a suit or a hero is baked:
//     node scripts/art/armour-hides.mjs            (from frontend/; every src/render/models/armour-*.glb, hat-*.glb and style-*.glb)
// The answer goes into the suit's own scene extras, `hides[hero][part]`: the lengths of runs, shown and hidden by turns, over the hero's triangles
// as the file has them, near copy and then far. src/render/armour.ts reads it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CHILD, HEROES } from '../../src/game/heroes.ts';

await MeshoptDecoder.ready;
const DIR = new URL('../../src/render/models/', import.meta.url);
const TYPES = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** A model at rest: metres, in the space it stands in. */
function read(file) {
  const b = readFileSync(new URL(file, DIR)), n = b.readUInt32LE(12), doc = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const view = (i) => {
    const v = doc.bufferViews[i], e = v.extensions?.EXT_meshopt_compression;
    if (!e) return { of: bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), stride: v.byteStride };
    const of = new Uint8Array(e.count * e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(of, e.count, e.byteStride, bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.mode, e.filter);
    return { of, stride: e.byteStride };
  };
  const numbers = (i, raw = false) => {
    const a = doc.accessors[i], { of, stride } = view(a.bufferView), k = WIDE[a.type], [get, size, most] = TYPES[a.componentType], step = stride ?? k * size;
    const from = new DataView(of.buffer, of.byteOffset, of.byteLength), out = new Float32Array(a.count * k);
    for (let r = 0; r < a.count; r++) for (let c = 0; c < k; c++) { const x = from[get]((a.byteOffset ?? 0) + r * step + c * size, true); out[r * k + c] = a.normalized && !raw ? x / most : x; }
    return out;
  };
  const skin = doc.skins[0], parent = new Map(doc.nodes.flatMap((x, i) => (x.children ?? []).map((c) => [c, i])));
  const at = (i) => { const p = doc.nodes[i].translation ?? [0, 0, 0], up = parent.has(i) ? at(parent.get(i)) : [0, 0, 0]; return p.map((x, k) => x + up[k]); };
  const prim = (name) => doc.meshes.find((m) => m.name === name)?.primitives[0], name = file.replace('.glb', ''), near = prim(name), far = prim(`${name}-far`);
  const p = numbers(near.attributes.POSITION), inverse = numbers(skin.inverseBindMatrices), root = at(skin.joints[0]);
  for (let i = 0; i < p.length; i++) p[i] = p[i] * inverse[(i % 3) * 5] + inverse[12 + (i % 3)] + root[i % 3];
  const joints = Object.fromEntries(skin.joints.map((j) => [doc.nodes[j].name, j]));
  return { p, head: 'head' in joints ? at(joints.head) : null, n: numbers(near.attributes.NORMAL), uv: numbers(near.attributes.TEXCOORD_0), joints: numbers(near.attributes.JOINTS_0, true), colour: near.attributes.COLOR_0 === undefined ? null : numbers(near.attributes.COLOR_0), names: skin.joints.map((i) => doc.nodes[i].name), near: numbers(near.indices), far: numbers(far.indices), bytes: b, doc, bin };
}

/** Which part of a suit hangs on this joint (src/render/armour.ts partOf). */
const partOf = (joint) => (/^head$/.test(joint) ? 'head' : /^(shin|foot|toe)/.test(joint) ? 'boots' : joint === 'shield' ? 'offhand' : 'chest');

const CELL = 0.005;
const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + z + 512, cell = (v) => Math.floor(v / CELL);
/** The cells of space that a part's plates pass through. */
function filled(suit, part) {
  const cells = new Set(), { p, near, joints, names } = suit;
  for (let t = 0; t < near.length; t += 3) {
    if (partOf(names[joints[near[t] * 4]]) !== part) continue;
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[near[t + k] * 3 + i])), steps = Math.ceil(Math.max(Math.hypot(...b.map((x, i) => x - a[i])), Math.hypot(...c.map((x, i) => x - a[i])), Math.hypot(...c.map((x, i) => x - b[i]))) / 0.003);
    for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) cells.add(key(...a.map((x, k) => cell(x + ((b[k] - x) * i + (c[k] - x) * j) / steps))));
  }
  return cells;
}

/** The ways one looks out from under a plate: straight, and round a cone to either side of it. */
const WAYS = [[0, 0], ...[0.6, 1.05].flatMap((lean, i) => Array.from({ length: 8 }, (_, k) => [lean, ((k + i / 2) * Math.PI) / 4]))];
const NARROW = WAYS.slice(0, 9);
/** How a hero's hair is marked (sculpt/bake.py PART). */
const HAIR = 0.4;
/** How far off a plate still covers, metres; and how far through it a fold may come and be under it all the same. */
const REACH = 0.11, THROUGH = { head: [0, 0.008, 0.018, 0.030], chest: [0, 0.008, 0.018, 0.026, 0.036, 0.046], boots: [0, 0.008, 0.018, 0.030] };
function covered(cells, part, x, y, z, nx, ny, nz, shallow = false, ways = WAYS) {
  const l = Math.hypot(nx, ny, nz) || 1, n = [nx / l, ny / l, nz / l], u = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]], ul = Math.hypot(...u), a = u.map((v) => v / ul), b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  const blocked = (o, [lean, turn]) => {
    const s = Math.sin(lean), c = Math.cos(lean), d = n.map((v, i) => v * c + (a[i] * Math.cos(turn) + b[i] * Math.sin(turn)) * s);
    for (let t = CELL; t < REACH; t += CELL * 0.7) if (cells.has(key(cell(o[0] + d[0] * t), cell(o[1] + d[1] * t), cell(o[2] + d[2] * t)))) return true;
    return false;
  };
  for (const deep of shallow ? THROUGH[part].slice(0, 3) : THROUGH[part]) {
    const o = [x - n[0] * deep, y - n[1] * deep, z - n[2] * deep];
    if (blocked(o, WAYS[0])) return ways.every((w) => blocked(o, w));
  }
  return false;
}

/** Each vertex's lock of hair or fur, or -1: a strip of a few triangles, or a rope of twice as many, whose place on the sheet hundreds of others share. */
function locks({ p, uv, near }) {
  const count = p.length / 3, of = Int32Array.from({ length: count }, (_, i) => i), top = (i) => { while (of[i] !== i) i = of[i] = of[of[i]]; return i; };
  for (let t = 0; t < near.length; t += 3) { of[top(near[t + 1])] = top(near[t]); of[top(near[t + 2])] = top(near[t]); }
  const shared = new Map(), at = (i) => `${uv[i * 2].toFixed(4)},${uv[i * 2 + 1].toFixed(4)}`, size = new Map();
  for (let i = 0; i < count; i++) { shared.set(at(i), (shared.get(at(i)) ?? 0) + 1); size.set(top(i), (size.get(top(i)) ?? 0) + 1); }
  const twins = new Map();
  for (let i = 0; i < count; i++) if (shared.get(at(i)) > 12) twins.set(top(i), (twins.get(top(i)) ?? 0) + 1);
  return Int32Array.from({ length: count }, (_, i) => { const k = top(i); return size.get(k) < 80 && (twins.get(k) ?? 0) > size.get(k) * 0.6 ? k : -1; });
}

/** The warden's cloak goes over the armour, and the cord on it. */
const cloaked = (who, hero, i) => who === 'warden' && (hero.colour?.[i * 4 + 3] === 0 || /^cloak/.test(hero.names[hero.joints[i * 4]]));

/** How far over a hat's brim a place on a head is, metres (sculpt/cast/_hats.py): what is over it is in the crown. */
const overBrim = (y, z) => 0.990 * (y - 1.655) - 0.139 * (z + 0.006);
/** Which vertices are of a ring on a lock that is gone: it would hang there by itself. */
function ringsOf({ p, joints, names }, lock, gone) {
  const near = new Set(), out = new Uint8Array(lock.length), at = (i, dx = 0, dy = 0, dz = 0) => key(cell(p[i * 3]) + dx, cell(p[i * 3 + 1]) + dy, cell(p[i * 3 + 2]) + dz), on = (i) => /^hair/.test(names[joints[i * 4]]);
  lock.forEach((k, i) => { if (k >= 0 && on(i) && gone(i)) for (let x = -3; x < 4; x++) for (let y = -3; y < 4; y++) for (let z = -3; z < 4; z++) near.add(at(i, x, y, z)); });
  lock.forEach((k, i) => { if (k < 0 && on(i) && near.has(at(i))) out[i] = 1; });
  return out;
}

/** What a hat hides is in its crown: hair hangs from under the brim as it did. But what is tied up high and comes down outside the crown would hang there cut off: that is put up under it, whole. */
function inHat(hero, lock) {
  const { p, near, far } = hero;
  const runs = [0], up = new Set();
  lock.forEach((k, i) => { if (k >= 0 && overBrim(p[i * 3 + 1], p[i * 3 + 2]) > 0.008 && Math.hypot(p[i * 3], p[i * 3 + 2] + 0.02) > 0.135) up.add(k); });
  const rings = ringsOf(hero, lock, (i) => up.has(lock[i]));
  let on = 0, hid = 0;
  for (const list of [near, far]) for (let t = 0; t < list.length; t += 3) {
    const over = [0, 1, 2].filter((k) => overBrim(p[list[t + k] * 3 + 1], p[list[t + k] * 3 + 2]) > 0.008).length, h = +(up.has(lock[list[t]]) || rings[list[t]] || over > (lock[list[t]] >= 0 ? 0 : 2));
    if (h !== on) { runs.push(0); on = h; }
    runs[runs.length - 1]++; hid += h;
  }
  return { runs, hid };
}

function hides(file, who, hero, lock, cells, part, helm, child) {
  const count = hero.p.length / 3, under = new Uint8Array(count), some = new Map();
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [hero.p[i * 3], hero.p[i * 3 + 1], hero.p[i * 3 + 2]], hair = lock[i] >= 0 && part === 'head';
    if (part === 'chest' && cloaked(who, hero, i)) continue;
    if (part === 'head' ? y < 1.45 : part === 'boots' ? y > 0.62 : y < 0.75) continue;
    // A boot has all of the leg that is below its top, and a helm all that is behind its brow: a cuff, a comb.
    const inside = part === 'boots' ? y < 0.462 && /^(shin|foot|toe)/.test(hero.names[hero.joints[i * 4]]) : helm && lock[i] < 0 && y > 1.6 && z < 0.03;
    if (!inside && !(hair ? covered(cells, part, x, y, z, x, y - 1.6, z) : covered(cells, part, x, y, z, hero.n[i * 3], hero.n[i * 3 + 1], hero.n[i * 3 + 2], /leather/.test(file) && /^(arm|clav)/.test(hero.names[hero.joints[i * 4]])) // the warden's own steel shoulder stays on over leather
      // A cord or a belt has sides, and what matters is where it lies.
      || (part === 'chest' && Math.hypot(x, z) > 0.06 && !/^(clav|arm|fore|hand|fing|thumb)/.test(hero.names[hero.joints[i * 4]]) && covered(cells, part, x, y, z, x * 0.8, 0, z + 0.01, false, NARROW)))) continue;
    under[i] = 1;
    if (lock[i] >= 0) some.set(lock[i], (some.get(lock[i]) ?? 0) + 1);
  }
  // A lock goes whole or not at all: under a helm if any of it is, or if it grows from the crown of the head, and elsewhere if a third is.
  const long = new Map(), roots = new Map();
  lock.forEach((k, i) => {
    if (k < 0) return;
    long.set(k, (long.get(k) ?? 0) + 1);
    const r = Math.hypot(hero.p[i * 3], hero.p[i * 3 + 1] - 1.6, hero.p[i * 3 + 2]);
    if (helm && !(roots.get(k)?.r <= r)) roots.set(k, { r, tucked: child || hero.p[i * 3 + 1] > 1.62 - 0.6 * Math.max(0, -hero.p[i * 3 + 2]) && (hero.p[i * 3 + 2] < 0.075 || hero.p[i * 3 + 1] > 1.655) });
  });
  for (let i = 0; i < count; i++) if (lock[i] >= 0) under[i] = roots.get(lock[i])?.tucked || (some.get(lock[i]) ?? 0) > (part === 'head' ? 0 : long.get(lock[i]) * 0.34) ? 1 : 0;
  if (part === 'head') ringsOf(hero, lock, (i) => under[i]).forEach((ring, i) => { if (ring) under[i] = 1; });
  // A fringe cut by herself stands out further than any helm is deep.
  if (child && helm) for (let i = 0; i < count; i++) if (Math.abs((hero.colour?.[i * 4 + 3] ?? 1) - HAIR) < 0.05 && hero.p[i * 3 + 1] > 1.52) under[i] = 1;
  const runs = [0];
  let on = 0, hid = 0;
  for (const list of [hero.near, hero.far]) for (let t = 0; t < list.length; t += 3) {
    const h = +(under[list[t]] + under[list[t + 1]] + under[list[t + 2]] > (part === 'chest' && hero.p[list[t] * 3 + 1] > 1.0 && !/^(clav|arm|fore)/.test(hero.names[hero.joints[list[t] * 4]]) ? 1 : 2)); // below the hoops, or in a sleeve, a hole would show
    if (h !== on) { runs.push(0); on = h; }
    runs[runs.length - 1]++; hid += h;
  }
  return { runs, hid };
}

/** What of a hero goes with their hair: the hair, and what is tied or strung on it, which is no skin, sits behind the brow and touches hair or hangs from its joints. */
function hairOf({ p, colour, joints, names, near, far }) {
  const count = p.length / 3, hair = (i) => Math.abs(colour[i * 4 + 3] - HAIR) < 0.045, at = (i, x = 0, y = 0, z = 0) => key(cell(p[i * 3]) + x, cell(p[i * 3 + 1]) + y, cell(p[i * 3 + 2]) + z), about = new Set();
  for (let i = 0; i < count; i++) if (hair(i)) for (let x = -4; x < 5; x++) for (let y = -4; y < 5; y++) for (let z = -4; z < 5; z++) about.add(at(i, x, y, z));
  // A tie is one thing, and goes whole.
  const of = Int32Array.from({ length: count }, (_, i) => i), top = (i) => { while (of[i] !== i) i = of[i] = of[of[i]]; return i; }, touching = new Map(), size = new Map();
  for (const list of [near, far]) for (let t = 0; t < list.length; t += 3) { of[top(list[t + 1])] = top(list[t]); of[top(list[t + 2])] = top(list[t]); }
  const could = (i) => colour[i * 4 + 3] > 0.95 && p[i * 3 + 1] > 1.2 && p[i * 3 + 2] < 0;
  for (let i = 0; i < count; i++) { const k = top(i); size.set(k, (size.get(k) ?? 0) + 1); if (could(i) && names[joints[i * 4]] === 'head' && about.has(at(i))) touching.set(k, (touching.get(k) ?? 0) + 1); }
  const goes = (i) => hair(i) || (could(i) && (/^(hair|plait)|^tail\d$/.test(names[joints[i * 4]]) || (touching.get(top(i)) ?? 0) > size.get(top(i)) * 0.15)), runs = [0];
  let on = 0, hid = 0;
  for (const list of [near, far]) for (let t = 0; t < list.length; t += 3) {
    const h = +([0, 1, 2].filter((k) => goes(list[t + k])).length > 1);
    if (h !== on) { runs.push(0); on = h; }
    runs[runs.length - 1]++; hid += h;
  }
  return { runs, hid };
}

/** A child's head as a grown one's is: what is made for that is made larger for her (src/render/armour.ts). She wears nothing else that hides her. */
function grown(hero, on) {
  for (let i = 0; i < hero.p.length; i++) hero.p[i] = (hero.p[i] - hero.head[i % 3]) / CHILD.head + on[i % 3];
  return hero;
}
const first = read(`hero-${HEROES[0].id}.glb`);
const heroes = HEROES.map(({ id: who, child }) => { const hero = read(`hero-${who}.glb`); return { who, child, hero: child ? grown(hero, first.head) : hero, lock: locks(hero) }; });
const dir = process.argv[2] ? process.argv.slice(2) : readdirSync(DIR).filter((f) => /^(armour|hat|style)-.*\.glb$/.test(f));
for (const file of dir) {
  const suit = read(file), out = {};
  for (const { who, child, hero, lock } of heroes) {
    if (/^style-/.test(file)) {
      if (!file.endsWith(`-${who}.glb`)) continue;
      const { runs, hid } = hairOf(child ? read(`hero-${who}.glb`) : hero);
      out[who] = { head: runs };
      console.log(`${file}: hides ${hid} triangles, ${runs.length} runs`);
      continue;
    }
    out[who] = {};
    for (const part of child ? ['head'] : ['head', 'chest', 'boots']) {
      const open = /crown|wreath|antlers/.test(file), cells = open ? new Set() : filled(suit, part); // hair stands about a crown as it likes
      if (!cells.size && part !== 'head') continue;
      const { runs, hid } = part === 'head' && /^hat-/.test(file) && !open ? inHat(hero, lock) : hides(file, who, hero, lock, cells, part, part === 'head' && !open, child);
      out[who][part] = runs;
      console.log(`${file} on ${who}: ${part} hides ${hid} of ${(hero.near.length + hero.far.length) / 3} triangles, ${runs.length} runs`);
    }
  }
  const scene = suit.doc.scenes[suit.doc.scene ?? 0];
  scene.extras = { ...scene.extras, hides: out };
  const said = Buffer.from(JSON.stringify(suit.doc)), json = Buffer.concat([said, Buffer.alloc((4 - (said.length % 4)) % 4, 32)]), tail = suit.bytes.subarray(20 + suit.bytes.readUInt32LE(12)), head = Buffer.alloc(20);
  head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + json.length + tail.length, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16);
  writeFileSync(new URL(file, DIR), Buffer.concat([head, json, tail]));
}
