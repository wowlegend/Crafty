// parts.ts: the mission's models (scripts/art/maps/), fetched when the first of them is drawn, in the ship's own material: one sheet of
// planks, rope, iron and gold for everything that floats, so what stands on a beach belongs with what sailed to it.
import { useEffect, useState } from 'react';
import type * as THREE from 'three';
import { preloadShip } from '../../../ship/ShipBody.jsx';
import { loadParts } from '../../../ship/shipModel.js';
import coveUrl from './models/cove.glb?url';
import islesUrl from './models/isles.glb?url';
import { askAgain } from '../../../utils/askAgain.ts';

const FILES = { cove: coveUrl, isles: islesUrl } as const;
export type PartsFile = keyof typeof FILES;
export interface Parts { shape: (name: string) => THREE.BufferGeometry | undefined; solid: THREE.MeshStandardMaterial; lit: THREE.MeshStandardMaterial }

const here = new Map<PartsFile, Parts>(), coming = new Map<PartsFile, Promise<Parts>>();
/** Fetch a file of models ahead of need; one that failed may be asked for again. */
export function preloadParts(file: PartsFile): Promise<Parts> {
  let p = coming.get(file);
  if (!p) {
    p = Promise.all([askAgain(() => loadParts(FILES[file])), preloadShip()]).then(([geometry, ship]) => {
      const parts: Parts = { shape: (name) => geometry[name]?.geometry, solid: ship.solid, lit: ship.lit };
      here.set(file, parts);
      return parts;
    });
    p.catch((err) => { coming.delete(file); console.warn(`the ${file} models did not load`, err); });
    coming.set(file, p);
  }
  return p;
}
/** The models of a file, or null until they are here. */
export function useParts(file: PartsFile): Parts | null {
  const [parts, setParts] = useState<Parts | null>(() => here.get(file) ?? null);
  useEffect(() => {
    let on = true;
    preloadParts(file).then((p) => { if (on) setParts(p); }, () => {});
    return () => { on = false; };
  }, [file]);
  return parts;
}
