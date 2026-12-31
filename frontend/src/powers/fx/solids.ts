// solids.ts: what a power makes of matter and not of light: ice standing out of the ground, stone torn from it. Two instanced draws
// in the scene's own light, on either renderer.
import * as THREE from 'three';
import { worldNow } from '../../game/worldClock.ts';
import { idols, orbit, orbs, pillars } from '../fields.ts';
import { bearer, inHandOf, stoneOf, theirs } from '../mirror.ts';
import { hand, spikes } from '../spells.ts';
import { flights } from '../stage.ts';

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
  out.computeVertexNormals();
  return out;
}
/** A torn stone about a metre through. */
function stone() {
  const g = new THREE.IcosahedronGeometry(0.5, 1), pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), n = 0.78 + 0.42 * h1(Math.round(x * 9) * 1.3 + Math.round(y * 9) * 7.1 + Math.round(z * 9) * 3.7);
    pos.setXYZ(i, x * n * 1.1, y * n * 0.86, z * n);
  }
  g.computeVertexNormals();
  return g;
}

const ICE = 260, STONES = 60;
/** How large a stone is that circles somebody. */
const CIRCLES_M = 0.42;
export function makeSolids() {
  const group = new THREE.Group();
  group.name = 'powers-solids';
  const ice = new THREE.InstancedMesh(crystal(), new THREE.MeshStandardMaterial({ color: '#BDE6FF', emissive: '#2A86C8', emissiveIntensity: 0.32, roughness: 0.14, metalness: 0, transparent: true, opacity: 0.86, flatShading: true }), ICE);
  const rock = new THREE.InstancedMesh(stone(), new THREE.MeshStandardMaterial({ color: '#857A6D', roughness: 0.96, flatShading: true }), STONES);
  for (const m of [ice, rock]) { m.count = 0; m.visible = false; m.frustumCulled = false; group.add(m); }
  ice.receiveShadow = rock.castShadow = rock.receiveShadow = true;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let nIce = 0, nRock = 0;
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
      nIce = nRock = 0;
      const rise = (from: number, until: number) => { const u = Math.min(1, (now - from) / 130); return (1 - (1 - u) ** 3) * (1 + 0.12 * Math.sin(Math.min(1, u) * Math.PI)) * Math.min(1, Math.max(0, (until - now) / 420)); };
      for (const s of spikes) cluster(s.x, s.y, s.z, s.h, 0.62, s.seed * 9, rise(s.from, s.until), 4);
      for (const p of pillars) {
        const up = rise(p.from, p.until);
        if (p.el === 'frost') cluster(p.x, p.y, p.z, 2.9, 0.9, p.seed * 9, up, 7);
        else if (p.el === 'steel' || p.el === 'dust') for (let i = 0; i < 4; i++) stones(p.x + (h1(p.seed + i) - 0.5) * 0.3, p.y + (0.35 + i * 0.68) * up - (1 - up), p.z + (h1(p.seed * 2 + i) - 0.5) * 0.3, 1.25 - i * 0.2, i * 1.7, p.seed + i);
      }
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
      for (const [m, n] of [[ice, nIce], [rock, nRock]] as const) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }
    },
    dispose() { for (const m of [ice, rock]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } },
  };
}
