// The waterfalls round the eye (world/torrents.ts): found a little at a time, the nearest squares of land first, made once and let go far behind.
// Each is two draws, and only where it is in the picture.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getClimateSeed, surfaceBlockAt } from '../world/climate.ts';
import { CELL, falls, sheetOf, sprayOf, torrentIn, type Torrent } from '../world/torrents.ts';
import { createFallsBed, HEARD } from '../audio/fallsBed.ts';
import { realDelta } from '../game/worldClock.ts';
import { lightTorrents, sprayMaterial, torrentMaterial } from './torrentLook.ts';

/** How far off a square may be, in squares, and when one is let go; how long a frame looks for more, ms, and each of the first ones in a world, which nobody sees yet, and how many those are; how near one has spray, metres; how often its sound is set, seconds. */
const REACH = 2, FORGET = 4, LOOK_MS = 0.7, FIRST_MS = 6, FIRST = 60, SPRAY = 900, LISTEN = 0.25;
const ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY;

interface Found { torrent: Torrent; group: THREE.Group; spray: THREE.Mesh; foot: THREE.Vector3 }

export function TorrentsView() {
  const group = useRef<THREE.Group>(null);
  const kit = useMemo(() => ({ bed: createFallsBed(), heard: 0, water: torrentMaterial(), spray: sprayMaterial(), seed: NaN, frames: 0, cells: new Map<string, Found | null>(), looking: null as { key: string; at: Generator<void, Torrent | null> } | null }), []);
  const drop = (found: Found | null | undefined) => { if (found) { found.group.removeFromParent(); for (const m of found.group.children) (m as THREE.Mesh).geometry.dispose(); } };
  useEffect(() => () => { for (const f of kit.cells.values()) drop(f); kit.cells.clear(); falls.clear(); kit.bed.stop(); kit.water.dispose(); kit.spray.dispose(); }, [kit]);

  useFrame(({ camera }, delta) => {
    const all = group.current, seed = getClimateSeed();
    if (!all || seed == null) return;
    if (kit.seed !== +seed) { for (const f of kit.cells.values()) drop(f); kit.cells.clear(); falls.clear(); kit.looking = null; kit.seed = +seed; kit.frames = 0; }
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
    if (!kit.looking) {
      let best = Infinity, key = '', bx = 0, bz = 0;
      for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) {
        const d = Math.hypot((cx + i + 0.5) * CELL - x, (cz + j + 0.5) * CELL - z), k = `${cx + i}_${cz + j}`;
        if (d < best && !kit.cells.has(k)) { best = d; key = k; bx = cx + i; bz = cz + j; }
      }
      if (key) kit.looking = { key, at: torrentIn(bx, bz, ground, kit.seed) };
      for (const [k, f] of kit.cells) { const [a, b] = k.split('_').map(Number) as [number, number]; if (Math.max(Math.abs(a - cx), Math.abs(b - cz)) > FORGET) { drop(f); kit.cells.delete(k); falls.delete(k); } }
    }
    for (const until = performance.now() + (kit.frames++ < FIRST ? FIRST_MS : LOOK_MS); kit.looking && performance.now() < until;) {
      const { value, done } = kit.looking.at.next();
      if (!done) continue;
      let found: Found | null = null;
      if (value) {
        const water = new THREE.Mesh(sheetOf(value, ground), kit.water), spray = new THREE.Mesh(sprayOf(value), kit.spray), foot = value.strands[0]!.at(-1)!;
        water.name = 'torrent'; spray.name = 'torrent-spray'; water.renderOrder = 1; spray.renderOrder = 3;
        found = { torrent: value, group: new THREE.Group().add(water, spray), spray, foot: new THREE.Vector3(foot.x, foot.y, foot.z) };
        all.add(found.group);
        falls.set(kit.looking.key, value);
      }
      kit.cells.set(kit.looking.key, found);
      kit.looking = null;
    }
    for (const f of kit.cells.values()) if (f) f.spray.visible = f.torrent.spray.length > 0 && f.foot.distanceTo(camera.position) < SPRAY;
  });
  return <group ref={group} name="torrents" />;
}
