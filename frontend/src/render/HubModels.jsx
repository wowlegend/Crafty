// The Hearth's outpost buildings as authored models (scripts/art/build-building.py), painted by vertex colour and drawn
// in the mobs' toon material, so they share the trees' and creatures' light. Until a building's model loads, or if it
// fails, that building keeps the block stand-in HubRender passes as `fallback`. This module and three's GLTFLoader are
// one lazy chunk.
import { useEffect, useState } from 'react';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergePaintedGeometry } from './paintedModel.js';
import { Static } from './Static.jsx';
import { MobToonMaterial } from './MobToonMaterial';
import forgeUrl from './models/building-forge.glb?url';
import stallUrl from './models/building-stall.glb?url';
import watchtowerUrl from './models/building-watchtower.glb?url';
import cabinUrl from './models/building-cabin.glb?url';

export const BUILDING_MODEL_URLS = Object.freeze({
  forge: forgeUrl, stall: stallUrl, watchtower: watchtowerUrl, cabin: cabinUrl,
});

/** Load each kind's model once; resolves to { kind: geometry } with null for a model that failed. */
export async function loadBuildingGeometries(load = (url) => new GLTFLoader().loadAsync(url)) {
  const out = {};
  await Promise.all(Object.entries(BUILDING_MODEL_URLS).map(async ([kind, url]) => {
    try {
      out[kind] = mergePaintedGeometry((await load(url)).scene);
    } catch (err) {
      console.warn(`[hub] ${kind} did not load`, err);
      out[kind] = null;
    }
  }));
  return out;
}

let shared = null;
/** The buildings' geometries, loaded once: the drawn building and its collider (world/StructureColliders.jsx) are one shape. */
export const hubGeometries = () => (shared ||= loadBuildingGeometries());

export default function HubModels({ buildings, fallback, load = hubGeometries }) {
  const [geometries, setGeometries] = useState(null);
  useEffect(() => {
    let live = true;
    load().then((g) => { if (live) setGeometries(g); });
    return () => { live = false; };
  }, [load]);
  useEffect(() => () => {
    if (geometries) for (const g of Object.values(geometries)) g?.dispose();
  }, [geometries]);
  return buildings.map((b, i) => {
    const geometry = geometries?.[b.kind];
    return (
      <Static key={i} position={[b.pos[0], 0, b.pos[1]]} rotation={[0, b.rot || 0, 0]}>
        {geometry ? (
          <mesh geometry={geometry} castShadow receiveShadow>
            <MobToonMaterial color="#ffffff" vertexColors />
          </mesh>
        ) : fallback(b.kind)}
      </Static>
    );
  });
}
