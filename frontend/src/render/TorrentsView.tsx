// The waterfalls round the eye (world/torrents.ts): found by a worker, the nearest squares of land first, made once and let go far behind.
// Each is three draws, and only where it is in the picture.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getClimateSeed } from '../world/climate.ts';
import { bedsOf, washed, type Beds } from '../world/brookBeds.ts';
import { loadedCover, type Cover } from '../world/loadedCover.ts';
import { CELL, falls, type Shape, type Torrent } from '../world/torrents.ts';
import type { AskedSquare, FoundThere } from '../world/torrents.job.ts';
import { helper, type Helper } from '../utils/helpers.ts';
import { createFallsBed, HEARD } from '../audio/fallsBed.ts';
import { realDelta } from '../game/worldClock.ts';
import { lightTorrents, sprayMaterial, torrentMaterial } from './torrentLook.ts';
import { surface } from './surface.ts';

/** How far off a square may be, in squares, and when one is let go; how near the spray and the stones are drawn, metres; seconds between two times the ear is asked. */
const REACH = 2, FORGET = 4, SPRAY = 900, STONES = 110, LISTEN = 0.25;
const geometryOf = ({ data, index, ball: [x, y, z, radius] }: Shape) => {
  const g = new THREE.BufferGeometry();
  for (const [name, numbers, size] of data) g.setAttribute(name, new THREE.BufferAttribute(numbers, size));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), radius);
  return g;
};

interface Found { torrent: Torrent; beds: Beds; group: THREE.Group; spray: THREE.Mesh; stones: THREE.Mesh; foot: THREE.Vector3 }

export function TorrentsView() {
  const group = useRef<THREE.Group>(null);
  const kit = useMemo(() => ({ bed: createFallsBed(), heard: 0, water: torrentMaterial(), spray: sprayMaterial(), stone: surface('rock', { color: '#BDBBB2', shaded: true, rough: 0.55, tile: 1.7 }), seed: NaN, /** What stands on the chunks that have been looked at for a brook, and at which version of them all. */ seen: new WeakSet<Cover>(), land: -1, cells: new Map<string, Found | null>(), worker: null as Helper | null, looking: false, /** The square all of whose neighbours are known. */ cx: NaN, cz: NaN }), []);
  const drop = (found: Found | null | undefined) => { if (found) { found.group.removeFromParent(); for (const m of found.group.children as THREE.Mesh[]) { m.geometry.dispose(); m.dispose(); } } };
  const rest = () => { kit.worker?.terminate(); kit.worker = null; kit.looking = false; kit.cx = NaN; };
  useEffect(() => () => { rest(); for (const f of kit.cells.values()) drop(f); kit.cells.clear(); falls.clear(); kit.bed.stop(); kit.water.dispose(); kit.spray.dispose(); }, [kit]);

  const stand = (key: string, cover: Cover) => { kit.seen.add(cover); loadedCover.set(key, cover); };
  const look = (all: THREE.Group, square: AskedSquare) => {
    const worker = kit.worker ??= helper('torrents');
    kit.looking = true;
    worker.onmessage = ({ data: { seed, cx, cz, fall } }: MessageEvent<FoundThere>) => {
      if (seed !== kit.seed) return;
      kit.looking = false;
      let found: Found | null = null;
      if (fall) {
        const water = new THREE.Mesh(geometryOf(fall.water), kit.water), spray = new THREE.Mesh(geometryOf(fall.spray), kit.spray), stones = new THREE.Mesh(geometryOf(fall.stones), kit.stone), foot = fall.torrent.strands[0]!.at(-1)!;
        water.name = 'torrent'; spray.name = 'torrent-spray'; water.renderOrder = 1; spray.renderOrder = 3; water.receiveShadow = stones.receiveShadow = true; stones.name = 'torrent-stones';
        const beds = bedsOf(fall.torrent);
        for (const [key, bed] of beds) { const cover = loadedCover.chunks.get(key); if (cover && kit.seen.has(cover)) stand(key, washed(key, cover, bed)); }
        found = { torrent: fall.torrent, beds, group: new THREE.Group().add(water, spray, stones), spray, stones, foot: new THREE.Vector3(foot.x, foot.y, foot.z) };
        all.add(found.group);
        falls.set(`${cx}_${cz}`, fall.torrent);
      }
      kit.cells.set(`${cx}_${cz}`, found);
    };
    worker.postMessage(square);
  };

  useFrame(({ camera }, delta) => {
    const all = group.current, seed = getClimateSeed();
    if (!all || seed == null) return;
    if (kit.seed !== +seed) { for (const f of kit.cells.values()) drop(f); kit.cells.clear(); falls.clear(); rest(); kit.seed = +seed; }
    const dt = realDelta(delta);
    lightTorrents(dt);
    if ((kit.heard += dt) > LISTEN) {
      kit.heard = 0;
      let near = HEARD + 1, right = 0;
      for (const f of kit.cells.values()) if (f) for (let i = 0, way = f.torrent.strands[0]!; i < way.length; i += 5) {
        const p = way[i]!, dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, p.y - camera.position.y, dz), e = camera.matrixWorld.elements;
        if (d < near) { near = d; right = (dx * e[0]! + dz * e[2]!) / Math.max(1, d); }
      }
      kit.bed.hear(near, right);
    }
    const { x, z } = camera.position, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (!kit.looking && (cx !== kit.cx || cz !== kit.cz)) {
      let best = Infinity, key = '', bx = 0, bz = 0;
      for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) {
        const d = Math.hypot((cx + i + 0.5) * CELL - x, (cz + j + 0.5) * CELL - z), k = `${cx + i}_${cz + j}`;
        if (d < best && !kit.cells.has(k)) { best = d; key = k; bx = cx + i; bz = cz + j; }
      }
      if (key && typeof Worker !== 'undefined') look(all, { seed: kit.seed, cx: bx, cz: bz }); else { rest(); kit.cx = cx; kit.cz = cz; }
      for (const [k, f] of kit.cells) { const [a, b] = k.split('_').map(Number) as [number, number]; if (Math.max(Math.abs(a - cx), Math.abs(b - cz)) > FORGET) { drop(f); kit.cells.delete(k); falls.delete(k); } }
    }
    if (kit.land !== loadedCover.version) {
      for (const [key, cover] of loadedCover.chunks) if (!kit.seen.has(cover)) {
        kit.seen.add(cover);
        const beds = [...kit.cells.values()].flatMap((f) => f?.beds.get(key) ?? []);
        if (beds.length) stand(key, washed(key, cover, beds));
      }
      kit.land = loadedCover.version;
    }
    for (const f of kit.cells.values()) if (f) {
      f.spray.visible = f.torrent.spray.length > 0 && f.foot.distanceTo(camera.position) < SPRAY;
      const { center, radius } = f.stones.geometry.boundingSphere!;
      f.stones.visible = radius > 0 && center.distanceTo(camera.position) < radius + STONES;
    }
  });
  return <group ref={group} name="torrents" />;
}
