// HerdsView.tsx: the herds round the player (world/herds.ts), a draw for those near by and one for the rest, each beast four words a frame.
import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { hooves } from '../audio/hooves.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { worldDelta } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { players, type Player } from '../net/players.ts';
import { asGeometry, herdGeometry } from '../render/herdShape.ts';
import type { WORKS } from '../render/herdMakers.ts';
import { BEAST_STRIDE, beastBuffer, COAT, createHerdMaterial } from '../render/herdMaterial.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { shown } from '../utils/turns.ts';
import { works } from '../utils/works.ts';
import { BREEDS, CELL, herdIn, homeHerd, Roaming, SEEN, type Breed, type Ground, type Herd } from './herds.ts';
import { inTheDark } from './caves/eyeLight.ts';
import { getClimateSeed, surfaceBlockAt } from './climate.ts';

/** How many beasts a full herd has, by how strong the card is, and how near one is drawn as it was modelled. */
const MANY = { low: 34, med: 48, high: 72 } as const, FINE_M = { low: 26, med: 40, high: 60 } as const;
/** And how near one has a skin, muscles and single locks of hair, and how many at once: as a herd parts round whoever stands in it, only those right by. Its body is made by a helper once its herd is there. */
const CLOSE_M = { low: 9, med: 13, high: 18 } as const, CLOSE_MOST = { low: 3, med: 6, high: 9 } as const, bodies = works<typeof WORKS>('herds', () => import('../render/herdMakers.ts'));
/** Over how much more than they are seen they grow from nothing. */
const FADES_M = 40;
/** None comes into being nearer than this, metres, but for the first look at the world. */
const UNSEEN = 150;
const DUST: Readonly<Record<Breed, string>> = { lyrehorn: '#c9a26a', oryx: '#e0c090', caribou: '#f2f6fc', horse: '#b09868' };
const colour = new THREE.Color();
const landAt = (x: number, z: number) => surfaceBlockAt(Math.floor(x), Math.floor(z));

/** The herd that is there now, for a film's director and whoever else has to find it. */
export const herdsLive: { herd: Roaming | null } = { herd: null };

/** Far, and, once they are made, near and close. */
interface Drawn { breed: Breed; meshes: THREE.Mesh[]; lists: THREE.InstancedInterleavedBuffer[] }

function makeHerds() {
  const group = new THREE.Group(), material = createHerdMaterial(), drawn = new Map<Breed, Drawn>();
  group.name = 'herds';
  let gone = false, reach = 1, herd: Roaming | null = null, seed: unknown, looks = 9, time = 0, dust = 0, coats: Float32Array = new Float32Array(0), was: Float32Array = new Float32Array(0), wx = 0, wz = 0;
  const cells = new Map<string, Herd | null>(), sound = hooves(), feet = new Map<Player['id'], { x: number; z: number; speed: number }>();
  const ground: Ground = {
    height: (x, z) => useGameStore.getState().getMobGroundLevel?.(x, z) ?? landAt(x, z).groundY + 0.5,
    land: (x, z) => landAt(x, z).groundY + 0.5,
    open: (x, z) => !landAt(x, z).isWater && Math.hypot(x, z) > 70,
  };
  const drawnOf = (breed: Breed): Drawn => {
    let it = drawn.get(breed);
    if (it) return it;
    const lists: THREE.InstancedInterleavedBuffer[] = [], meshes: THREE.Mesh[] = [], add = (shape: THREE.InstancedBufferGeometry) => {
      const mesh = new THREE.Mesh(shape, material);
      lists.push(beastBuffer(shape, MANY.high));
      shape.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
      mesh.name = `herd ${breed}`; mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false;
      group.add(mesh); meshes.push(mesh);
    };
    add(herdGeometry(breed, 'far'));
    void bodies(breed).then((made) => { if (!gone) { add(asGeometry(made.near)); add(asGeometry(made.close)); } });
    drawn.set(breed, it = { breed, meshes, lists });
    return it;
  };
  const hide = () => { for (const { meshes } of drawn.values()) for (const m of meshes) m.visible = false; };
  const leave = () => { herd = herdsLive.herd = null; hide(); };

  /** The nearest herd that is not here yet. */
  const look = (x: number, z: number, many: number) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), n = Number(getClimateSeed()) || 0;
    const best: { herd: Herd | null } = { herd: null };
    let near = SEEN + FADES_M - 2; // while they are still nothing
    const ask = (key: string, make: () => Herd | null) => {
      if (!cells.has(key)) { cells.set(key, make()); if (cells.size > 90) cells.delete(cells.keys().next().value!); }
      const h = cells.get(key), d = h ? Math.hypot(h.x - x, h.z - z) : Infinity;
      if (h && d < near && (d > UNSEEN || time < 20)) { near = d; best.herd = h; } // nobody sees them come out of the air
    };
    if (Math.hypot(x, z) < 500) ask('home', () => homeHerd(n, landAt));
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) ask(`${cx + i}_${cz + j}`, () => herdIn(cx + i, cz + j, n, landAt));
    const of = best.herd;
    if (!of) return;
    herd = herdsLive.herd = new Roaming(of, many, makeSeededRandom(`herd ${of.key} ${n}`), ground);
    const { coats: all } = BREEDS[of.breed];
    coats = new Float32Array(herd.beasts.length * 4); was = new Float32Array(herd.beasts.length * 8).fill(NaN);
    herd.beasts.forEach((b, i) => { colour.set(all[Math.floor(b.dice * all.length)]!).multiplyScalar(0.88 + ((b.dice * 7) % 0.24)); coats.set([colour.r, colour.g, colour.b, COAT[of.breed]], i * 4); });
  };

  /** Writes each beast into the list of the near or the far, about the herd's own middle: a float has no room for a place ten thousand metres out. */
  const write = (h: Roaming, eye: THREE.Vector3, fineM: number, closeM: number) => {
    const { meshes, lists } = drawnOf(h.of.breed), n = meshes.map(() => 0), first = Number.isNaN(was[0]!), mx = h.x, mz = h.z, my = h.beasts[0]!.floor;
    for (let i = 0; i < h.beasts.length; i++) {
      const b = h.beasts[i]!, away = Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z), k = away > fineM || !meshes[2] ? 0 : away < closeM ? 2 : 1, to = lists[k]!.array as Float32Array, o = n[k]! * BEAST_STRIDE, w = i * 8, far = Math.hypot(b.x - eye.x, b.z - eye.z), size = b.size * Math.min(1, Math.max(0, (SEEN + FADES_M - far) / FADES_M));
      n[k]!++;
      to[o] = b.x - mx; to[o + 1] = b.y - my; to[o + 2] = b.z - mz; to[o + 3] = b.yaw; to[o + 4] = b.phase; to[o + 5] = b.gait; to[o + 6] = b.graze; to[o + 7] = b.dice;
      to[o + 8] = b.slope; to[o + 9] = b.bank; to[o + 10] = b.look; to[o + 11] = size;
      for (let q = 0; q < 8; q++) to[o + 12 + q] = first ? to[o + q]! : was[w + q]!;
      // Where it stood a frame ago is told from where the mesh was then, and a stride that began anew goes on from below nought.
      if (!first && to[o + 16]! > b.phase + 0.5) to[o + 16]! -= 1;
      for (let q = 0; q < 4; q++) to[o + 20 + q] = coats[i * 4 + q]!;
      for (let q = 0; q < 8; q++) was[w + q] = to[o + q]!;
    }
    meshes.forEach((m, k) => {
      m.visible = n[k]! > 0;
      m.position.set(mx, my, mz);
      (m.geometry as THREE.InstancedBufferGeometry).instanceCount = n[k]!;
      const l = lists[k]!;
      l.clearUpdateRanges(); l.addUpdateRange(0, n[k]! * BEAST_STRIDE); l.needsUpdate = true;
    });
  };

  return {
    group,
    step(delta: number, camera: THREE.Camera) {
      const st = useGameStore.getState(), p = st.playerPosition, here = getClimateSeed();
      time += delta;
      if (!p) return;
      if (seed !== here) { seed = here; cells.clear(); leave(); }
      if (Math.hypot(p.x - wx, p.z - wz) > 40) { time = 0; looks = 9; } // carried to another place, they find its herd at home
      wx = p.x; wz = p.z;
      const under = inTheDark() > 0.5;
      if ((looks += delta) > 0.7) {
        looks = 0;
        if (herd && Math.hypot(herd.x - p.x, herd.z - p.z) > SEEN + 45) leave();
        if (!herd && !under) look(p.x, p.z, MANY[st.qualityTier]);
      }
      if (!herd) { sound(0, 0, camera, 0, 0); return; }
      // How fast each player goes is told from where they were.
      const who = players().map(({ id, x, z }) => {
        const f = feet.get(id) ?? { x, z, speed: 0 };
        if (delta > 0) f.speed += (Math.min(30, Math.hypot(x - f.x, z - f.z) / delta) - f.speed) * Math.min(1, delta * 6);
        f.x = x; f.z = z; feet.set(id, f);
        return f;
      });
      herd.step(delta, who);
      group.visible = !under;
      if (under) { sound(0, 0, camera, 0, 0); return; }
      write(herd, camera.position, FINE_M[st.qualityTier], CLOSE_M[st.qualityTier] * reach);
      const by = (drawn.get(herd.of.breed)?.meshes[2]?.geometry as THREE.InstancedBufferGeometry | undefined)?.instanceCount ?? 0;
      reach = Math.max(0.3, Math.min(1, reach + (by > CLOSE_MOST[st.qualityTier] ? -1.2 : 0.3) * delta));
      // The ground they tear up, behind those in the rear, and the thunder of it.
      let runs = 0;
      for (const b of herd.beasts) runs += Math.max(0, b.gait);
      const far = Math.hypot(herd.x - p.x, herd.z - p.z);
      dust += delta * Math.min(14, runs * 0.4);
      while (dust > 1) {
        dust -= 1;
        const b = herd.beasts[Math.floor(Math.random() * herd.beasts.length)]!;
        if (b.gait > 0.5 && b.leapt < 0 && far < 120) GameMethods.scatter?.dust(b.x - Math.sin(b.yaw) * 0.5, b.floor + 0.1, b.z - Math.cos(b.yaw) * 0.5, DUST[herd.of.breed], 0.75, 1, 0.2, 0.3);
      }
      sound(delta > 0 ? runs : 0, far, camera, herd.x, herd.z);
    },
    dispose() { gone = true; leave(); for (const { meshes } of drawn.values()) for (const m of meshes) m.geometry.dispose(); material.dispose(); sound(0, 0, null, 0, 0); },
  };
}

/** They come once the first picture of the world is there. */
export function HerdsView() {
  const [herds, setHerds] = useState<ReturnType<typeof makeHerds> | null>(null);
  useEffect(() => {
    let gone = false, mine: ReturnType<typeof makeHerds> | null = null;
    void shown().then(() => { if (!gone) setHerds(mine = makeHerds()); });
    return () => { gone = true; mine?.dispose(); };
  }, []);
  useFrame(({ camera }, delta) => herds?.step(Math.min(worldDelta(delta), 0.1), camera));
  return herds && <primitive object={herds.group} />;
}
