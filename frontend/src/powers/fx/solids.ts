// solids.ts: what a power makes of matter and not of light: ice standing out of the ground, stone torn from it, and what a weapon's wonder leaves
// (a blade, a bomb, a bubble: ../wonders.ts). Instanced draws
// in the scene's own light, on either renderer.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldNow } from '../../game/worldClock.ts';
import { opens } from '../../render/seeThroughNode.ts';
import { makeWarmUp } from '../../render/warmUp.ts';
import { breakingWater, bubbleSkin, spikeIce, tornStone } from './matter.ts';
import { idols, orbit, orbs, pillars } from '../fields.ts';
import { bearer, inHandOf, stoneOf, theirs } from '../mirror.ts';
import { hand, spikes } from '../spells.ts';
import { flights } from '../stage.ts';
import { heightOf } from '../bodies.ts';
import { chain, left } from '../wonders.ts';

const h1 = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** A crystal a metre tall and about 0.3 wide: six uneven sides and a slanted point. */
function crystal() {
  const g = new THREE.CylinderGeometry(0.13, 0.17, 0.72, 6, 1).translate(0, 0.36, 0), tip = new THREE.ConeGeometry(0.13, 0.3, 6, 1).translate(0, 0.87, 0);
  const a = g.toNonIndexed(), b = tip.toNonIndexed(), pos = new Float32Array([...a.getAttribute('position').array, ...b.getAttribute('position').array]);
  for (let i = 0; i < pos.length; i += 3) {
    const k = Math.round(Math.atan2(pos[i + 2], pos[i]) * 3 / Math.PI), y = pos[i + 1];
    const w = 0.78 + 0.5 * h1(k + 3.1);
    pos[i] *= w; pos[i + 2] *= w;
    if (y > 1) pos[i] += 0.05; else if (y > 0.7) pos[i + 1] += 0.09 * (h1(k * 1.7) - 0.5);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([...a.getAttribute('uv').array, ...b.getAttribute('uv').array]), 2));
  out.computeVertexNormals();
  return out;
}
/** A torn stone about a metre through: broken off on fifteen sides, and worn a little where they meet. */
function stone() {
  const g = new THREE.IcosahedronGeometry(0.5, 7);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const out = mergeVertices(g, 1e-4), pos = out.getAttribute('position'), v = new THREE.Vector3();
  const sides = Array.from({ length: 15 }, (_, i) => { const y = 1 - (i + 0.5) / 7.5, a = i * 2.4 + h1(i) * 0.9, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r, 0.36 + 0.15 * h1(i * 3.7)] as const; });
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let soft = 0;
    for (const [x, y, z, d] of sides) { const c = v.x * x + v.y * y + v.z * z; if (c > 0.05) soft += (c / d) ** 40; }
    v.multiplyScalar(soft ** (-1 / 40) * (1 + 0.035 * Math.sin(v.x * 11 + v.y * 7) * Math.sin(v.z * 9 - v.y * 5)));
    pos.setXYZ(i, v.x * 1.12, v.y * 0.88, v.z);
  }
  out.computeVertexNormals();
  return out;
}

/** A blade a metre long, point up: a narrow diamond, with the ridge down its middle. */
function steel() {
  const w = 0.085, d = 0.026, shoulder = 0.78, at = [[w, 0], [0, d], [-w, 0], [0, -d]] as const, pos: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, z] = at[i], [u, v] = at[(i + 1) % 4];
    const rows = [0, 0.3, 0.5, shoulder];
    for (let r = 0; r < 3; r++) { const lo = rows[r], hi = rows[r + 1]; pos.push(x, lo, z, u, hi, v, u, lo, v, x, lo, z, x, hi, z, u, hi, v); }
    pos.push(x, shoulder, z, 0, 1.06, 0, u, shoulder, v);
  }
  const g = new THREE.BufferGeometry(), tint = new Float32Array(pos.length), c = new THREE.Color(), hot = new THREE.Color('#FFAE3C'), dark = new THREE.Color('#4E5A68'), edge = new THREE.Color('#A9B6C4');
  // Fresh out of the ground it is hot at its foot, dark up its middle, and bright at the point.
  for (let i = 0; i < pos.length; i += 3) { const y = pos[i + 1]; c.copy(dark).lerp(y < 0.4 ? hot : edge, y < 0.1 ? 1 : y < 0.4 ? 0.35 : y < 0.6 ? 0 : 0.8); tint.set([c.r, c.g, c.b], i); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  g.computeVertexNormals();
  return g;
}
/** A bomb as a child draws one: a ball, a neck and a bit of cord. */
function bomb() {
  const parts = [new THREE.SphereGeometry(0.3, 18, 14), new THREE.CylinderGeometry(0.1, 0.12, 0.12, 12).translate(0, 0.31, 0), new THREE.CylinderGeometry(0.018, 0.018, 0.2, 5).rotateZ(-0.5).translate(0.05, 0.44, 0)].map((g) => g.toNonIndexed());
  const pos = new Float32Array(parts.flatMap((g) => [...g.getAttribute('position').array])), nor = new Float32Array(parts.flatMap((g) => [...g.getAttribute('normal').array])), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** A link of chain, 0.3 long. */
const link = () => new THREE.TorusGeometry(0.085, 0.028, 6, 12).scale(1.55, 1, 1);
/** A breaking wave five metres across, its crest thrown forward: its `uv` runs across it and from its back, over the crest, to its foot (matter.ts draws the water). */
function breaker() {
  const side = new THREE.CatmullRomCurve3([[-2.3, 0], [-1.4, 0.26], [-0.8, 0.66], [-0.3, 1.14], [0.12, 1.44], [0.52, 1.5], [0.86, 1.3], [0.98, 1], [0.84, 0.9], [0.62, 1.04], [0.36, 0.98], [0.22, 0.7], [0.28, 0.34], [0.56, 0]].map(([z, y]) => new THREE.Vector3(0, y, z))).getPoints(44);
  const across = 48, pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= across; i++) {
    const u = i / across, fall = Math.min(1, Math.sin(u * Math.PI) * 1.9) ** 0.6, x = (u - 0.5) * 5.2, bow = (Math.sin(x * 2.3) + Math.sin(x * 5.1 + 1) * 0.6) * 0.09;
    side.forEach(({ y, z }, k) => {
      const v = k / (side.length - 1), high = Math.max(0, y) / 1.5, lump = Math.sin(x * 7 + k * 0.5) * Math.sin(k * 0.9 - x * 3) * 0.045 * high;
      pos.push(x, Math.max(0, y) * fall * (1 + bow * 0.7) + lump, z * (0.55 + 0.45 * fall) - (1 - fall) * 0.9 + bow * high * 1.6 + lump);
      uv.push(u, v);
      if (i < across && k < side.length - 1) { const a = i * side.length + k, b = a + side.length; index.push(a, a + 1, b, a + 1, b + 1, b); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

const LINKS = 70;
const ICE = 260, STONES = 60, BLADES = 60, FEW = 10;
/** How large a stone is that circles somebody. */
const CIRCLES_M = 0.42;
export function makeSolids() {
  const group = new THREE.Group();
  group.name = 'powers-solids';
  // What stands up out of the ground opens before the lens: the hero's own pillar hid whom they struck.
  const ice = new THREE.InstancedMesh(crystal(), opens(spikeIce()), ICE);
  ice.geometry.setAttribute('aOwn', new THREE.InstancedBufferAttribute(Float32Array.from({ length: ICE }, (_, i) => h1(i + 0.5)), 1));
  const rock = new THREE.InstancedMesh(stone(), opens(tornStone()), STONES);
  const blade = new THREE.InstancedMesh(steel(), new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#5A3208', emissiveIntensity: 0.16, roughness: 0.34, metalness: 0.45, side: THREE.DoubleSide }), BLADES);
  const ball = new THREE.InstancedMesh(bomb(), new THREE.MeshStandardMaterial({ color: '#23262E', emissive: '#20242E', emissiveIntensity: 0.3, roughness: 0.28, metalness: 0.2 }), FEW);
  const film = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 28, 20), bubbleSkin(), FEW);
  const links = new THREE.InstancedMesh(link(), new THREE.MeshStandardMaterial({ color: '#E9C77A', emissive: '#C47A12', emissiveIntensity: 0.4, roughness: 0.35, metalness: 0.3 }), LINKS);
  const wave = new THREE.InstancedMesh(breaker(), breakingWater(), 4);
  const warm = makeWarmUp();
  const all = [ice, rock, blade, ball, film, links, wave];
  for (const m of all) { m.count = 0; m.visible = false; m.frustumCulled = false; group.add(m); }
  ice.receiveShadow = rock.castShadow = rock.receiveShadow = blade.castShadow = ball.castShadow = true;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let nIce = 0, nRock = 0, nBlade = 0, nBall = 0, nFilm = 0, nLinks = 0, nWave = 0;
  const put = (mesh: THREE.InstancedMesh, n: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, w: number, h: number) => {
    mesh.setMatrixAt(n, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(w, h, w)));
  };
  /** A cluster round a place: one tall, others leaning off it, up out of the ground in a moment and back down at the end. */
  const cluster = (x: number, y: number, z: number, h: number, wide: number, seed: number, up: number, n: number) => {
    for (let i = 0; i < n && nIce < ICE; i++) {
      const a = h1(seed + i * 1.9) * Math.PI * 2, r = i ? wide * (0.25 + 0.4 * h1(seed + i)) : 0, tall = h * (i ? 0.42 + 0.35 * h1(seed * 3 + i) : 1), lean = i ? 0.32 + 0.3 * h1(seed * 5 + i) : 0.08 * (h1(seed) - 0.5);
      put(ice, nIce++, x + Math.cos(a) * r, y - 0.12 - tall * (1 - up), z + Math.sin(a) * r, Math.sin(a) * lean, h1(seed + i * 4) * 6, -Math.cos(a) * lean, (i ? 1.15 : 1.9) * wide * (0.8 + 0.4 * h1(seed * 2 + i)), tall);
    }
  };
  const stones = (x: number, y: number, z: number, size: number, turn: number, seed: number) => { if (nRock < STONES) put(rock, nRock++, x, y, z, turn * 0.7 + seed, turn + seed * 3, seed * 5, size, size); };

  return {
    group,
    step() {
      const now = worldNow();
      nIce = nRock = nBlade = nBall = nFilm = nLinks = nWave = 0;
      const rise = (from: number, until: number) => { const u = Math.min(1, (now - from) / 130); return (1 - (1 - u) ** 3) * (1 + 0.12 * Math.sin(Math.min(1, u) * Math.PI)) * Math.min(1, Math.max(0, (until - now) / 420)); };
      for (const s of spikes) cluster(s.x, s.y, s.z, s.h, 0.62, s.seed * 9, rise(s.from, s.until), 4);
      for (const p of pillars) {
        const up = rise(p.from, p.until);
        if (p.el === 'frost') cluster(p.x, p.y, p.z, 2.9, 0.9, p.seed * 9, up, 7);
        else if (p.el === 'steel' || p.el === 'dust') for (let i = 0; i < 4; i++) stones(p.x + (h1(p.seed + i) - 0.5) * 0.3, p.y + (0.35 + i * 0.68) * up - (1 - up), p.z + (h1(p.seed * 2 + i) - 0.5) * 0.3, 1.25 - i * 0.2, i * 1.7, p.seed + i);
      }
      for (const l of left) {
        const up = rise(l.from, l.until), turn = l.seed * Math.PI * 2, lean = 0.12 + 0.2 * h1(l.seed * 7);
        if (l.kind === 'blade' && nBlade < BLADES) put(blade, nBlade++, l.x, l.y - l.size * (1 - up) - 0.06, l.z, Math.sin(turn) * lean, turn * 3, -Math.cos(turn) * lean, 1.15 * Math.sqrt(l.size), l.size);
        else if (l.kind === 'bomb' && nBall < FEW) { const beat = 1 + 0.16 * Math.abs(Math.sin((now - l.from) * (0.004 + 0.012 * ((now - l.from) / (l.until - l.from))))); put(ball, nBall++, l.x, l.y + 0.1, l.z, 0.2, turn, 0.15, l.size * beat * up, l.size * beat * up); }
        else if (l.kind === 'wave' && nWave < 4) put(wave, nWave++, l.x, l.y - 0.08, l.z, 0, Math.atan2(l.dx ?? 0, l.dz ?? 1), 0, 1, l.size * up);
        else if (l.kind === 'bubble' && nFilm < FEW) { const w = 0.05 * Math.sin(now * 0.006 + turn); put(film, nFilm++, l.x, l.y, l.z, 0, now * 0.0006, 0, l.size * (1 + w) * up, l.size * (1 - w) * up); }
      }
      if (now < chain.until) chain.all.forEach((e, i) => {
        const o = chain.all[i + 1];
        if (!o) return;
        // It hangs between them, more the nearer they are.
        const a = e.position, b = o.position, ya = a.y - 0.5 + heightOf(e) * 0.55, yb = b.y - 0.5 + heightOf(o) * 0.55, d = Math.hypot(b.x - a.x, yb - ya, b.z - a.z), n = Math.min(16, Math.max(3, Math.round(d / 0.24))), sag = Math.min(0.6, 0.9 / (0.6 + d)), yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
        for (let k = 0; k <= n && nLinks < LINKS; k++) { const u = k / n; put(links, nLinks++, a.x + (b.x - a.x) * u, ya + (yb - ya) * u - sag * 4 * u * (1 - u), a.z + (b.z - a.z) * u, k % 2 ? Math.PI / 2 : 0, yaw, 0, 1.15, 1.15); }
      });
      for (const d of idols) {
        const up = rise(d.from, d.until);
        for (let i = 0; i < 3; i++) stones(d.x, d.y + (0.3 + i * 0.55) * up - (1 - up), d.z, [1.05, 0.72, 0.5][i], i * 0.9, 0.3 * i + 0.1);
      }
      for (const f of flights) if (f.kind === 'rock') stones(f.x, f.y, f.z, f.size, (now - f.born) * 0.012, h1(f.born));
      for (const o of orbs) if (o.rock) stones(o.x, o.y, o.z, CIRCLES_M, now * 0.004, h1(o.since));
      if (hand.rock) { const u = Math.min(1, (now - hand.since) / 200); stones(hand.rock.x, hand.rock.y, hand.rock.z, 1.35 * u, now * 0.0012, 0.4); }
      for (const [id, w] of theirs) {
        const at = w.orbs.length || w.held?.rock ? bearer(id) : null;
        if (!at) continue;
        w.orbs.forEach((o, i) => { if (o.rock) { const q = orbit(at.body, i, w.orbs.length, o.since, now, true); stones(q.x, q.y, q.z, CIRCLES_M, now * 0.004, h1(o.since)); } });
        if (w.held?.rock && !inHandOf(w)) { const q = stoneOf(at); stones(q.x, q.y, q.z, 1.35 * Math.min(1, (now - w.held.from) / 200), now * 0.0012, 0.4); }
      }
      const warming = warm(); // the first ridge of ice stood in the air, unseen, while the card learnt to draw it
      for (const [m, n] of [[ice, nIce], [rock, nRock], [blade, nBlade], [ball, nBall], [film, nFilm], [links, nLinks], [wave, nWave]] as const) { m.count = n; m.visible = n > 0 || (warming && (m === ice || m === rock || m === film || m === wave)); if (n) m.instanceMatrix.needsUpdate = true; }
    },
    dispose() { for (const m of all) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } },
  };
}
