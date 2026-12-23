// The world's trees, drawn (render/trees): the forest deals the standing trees to near, mid and far draws each frame, and
// this mounts a mesh for each draw as its shape first comes into the world. A worker grows the shapes and unpacks
// their textures. This module is one lazy chunk, mounted once the world streams.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import TreeModelsWorker from './trees/treeModels.worker.js?worker';
import { createForest, LEVEL_AT } from './trees/forest.js';
import { treePainter } from './trees/treePainter.js';
import { foliageLayers, foliageTextures } from './trees/foliage.ts';
import { TREE_KIND } from '../world/treeKinds.js';
import { loadedTrees } from '../world/loadedTrees.js';
import { getClimateSeed } from '../world/climate.js';
import { greatTreesAround } from './trees/greatTrees.js';
import { useGameStore } from '../store/useGameStore';
import { skyFrameRef } from './mood.js';
import { markShadowCastersChanged } from './shadowSchedule.js';
import { useWebGPUCanvas } from './webgpuCanvas.js';
import { crowns, thickGrass } from './sward/crowns.ts';
import { TREES } from './sward/leafShaders.ts';
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../ui/panels/lazyPanels.js';

/** How far off a great tree is drawn, metres, and how far the player walks before they are looked for again. */
const GREAT_SIGHT = 1100;
const GREAT_STEP = 48;

/** Where the levels cross while the near one's leaves are leaves: a tree with fewer of them the further off it is costs little. */
const LEAFY_AT = { low: [16, 32], med: [30, 54], high: [46, 74] };
const NOBODY = { trees: [], shares: [], count: 0 };
/** All the trees of a near draw get leaves of their own, or none do. */
function dealCrown(d) {
  const { count } = crowns;
  if (count + d.count > TREES) return false;
  for (let i = 0; i < d.count; i++) if (!crowns.add(d.trees[i], d.shares[i])) { crowns.count = count; return false; }
  return true;
}

/** The forest, its shapes and its meshes, driven once a frame. `grow(message)` asks the worker; `told` hears it. */
export function createTreeStage({ group, webgpu, grow }) {
  const forest = createForest();
  const shapes = new Map(); // shape -> its three grown levels, null while the worker grows it
  const meshes = new Map(); // draw key -> mesh
  let painter = null, looked = null;
  grow({ type: 'layers' });

  /** `bare`: the near level while its leaves are drawn as leaves (render/sward). */
  function meshOf(d, bare = false) {
    const key = bare ? `bare-${d.key}` : d.key;
    let mesh = meshes.get(key);
    if (mesh) return mesh;
    if (!shapes.has(d.shape)) {
      shapes.set(d.shape, null);
      const [kind, variant] = d.shape.split('-');
      grow({ type: 'shape', kind, variant: Number(variant), apart: thickGrass() });
      // A bare tree that is to come into leaf (missions/mend) has its leaves grown before they are asked for.
      const next = kind === 'coralbare' ? `coral-${variant}` : '';
      if (next && !shapes.has(next)) { shapes.set(next, null); grow({ type: 'shape', kind: 'coral', variant: Number(variant), apart: thickGrass() }); }
    }
    const grown = shapes.get(d.shape);
    if (!grown || !painter) return null;
    mesh = painter.mesh(bare ? grown.bare : grown[d.level], d.shadow);
    mesh.name = `trees-${key}`;
    mesh.frustumCulled = false; // the forest has already asked the view about every tree
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 1 + d.level; // after the land and the near trees first: what they hide is not shaded
    meshes.set(key, mesh);
    group.add(mesh);
    return mesh;
  }

  return {
    forest,
    /** A new worker answers: ask it for what the lost one never sent. */
    again() {
      for (const [shape, grown] of shapes) if (!grown) shapes.delete(shape); // each is asked for again as it is next drawn
    },
    told(message) {
      if (message.type === 'layers') painter = treePainter(message.layers, webgpu, (l) => foliageTextures(l, useGameStore.getState().qualityTier));
      else {
        shapes.set(message.shape, Object.assign(message.grown, { bare: message.bare }));
        crowns.shape(message.shape, message.bare?.twigs);
      }
    },
    frame({ camera, loaded, tier, key, now, time }) {
      const changed = forest.sync(loaded);
      const { x, z } = camera.position, seed = getClimateSeed();
      if (changed || !looked || looked.seed !== seed || Math.hypot(looked.x - x, looked.z - z) > GREAT_STEP) {
        looked = { x, z, seed };
        forest.setGreats(greatTreesAround(seed, x, z, GREAT_SIGHT), TREE_KIND.great);
      }
      const cast = forest.deal(camera, key, (crowns.on ? LEAFY_AT : LEVEL_AT)[tier] ?? LEVEL_AT.low, now);
      let grew = false;
      crowns.begin();
      for (const d of forest.draws.values()) {
        if (d.shadow && painter?.casts === 'itself') continue;
        const had = meshes.has(d.key);
        if (!d.shadow && d.level === 0 && crowns.has(d.shape)) {
          const leafy = crowns.on && d.count > 0 && painter && dealCrown(d);
          if (leafy) painter.fill(meshOf(d, true), d);
          else if (meshes.has(`bare-${d.key}`)) painter.fill(meshOf(d, true), NOBODY);
          if (leafy) { if (had) painter.fill(meshOf(d), NOBODY); continue; }
        }
        if (d.count === 0 && !had) continue;
        const mesh = meshOf(d);
        if (!mesh) continue;
        grew ||= !had;
        painter.fill(mesh, d);
      }
      crowns.end();
      if (painter?.uniforms) {
        painter.uniforms.time.value = time;
        painter.uniforms.tick.value = (painter.uniforms.tick.value + 1) % 64;
      }
      if (cast || grew) markShadowCastersChanged();
    },
    dispose() {
      for (const mesh of meshes.values()) { group.remove(mesh); mesh.geometry.dispose(); }
      meshes.clear();
      painter?.dispose();
    },
  };
}

export default function TreeField({ loaded = loadedTrees }) {
  const group = useRef();
  const webgpu = useWebGPUCanvas();
  const invalidate = useThree((s) => s.invalidate);
  const stage = useRef(null);
  const worker = useMemo(() => ({ current: null }), []);
  useEffect(() => {
    // Its script is one file that can fail to come (flaky Wi-Fi, a tab from before a deploy), and the trees are solid
    // whether or not they are drawn: it is started again as a lost chunk is asked for again (ui/panels/lazyPanels.js). An
    // error in one that has answered is one shape's, and costs that shape alone.
    let lost = 0, timer = 0;
    const hear = (data) => { if (stage.current !== s) return; s.told(data); invalidate(); };
    const start = () => {
      let came = false;
      const w = (worker.current = new TreeModelsWorker());
      w.onmessage = ({ data }) => { came = true; hear(data); };
      w.onerror = () => {
        if (came) return;
        w.terminate();
        if (lost < SLOT_RETRIES) timer = window.setTimeout(() => { start(); stage.current?.again(); }, SLOT_RETRY_MS * 2 ** lost);
        lost += 1;
      };
    };
    start();
    const s = (stage.current = createTreeStage({ group: group.current, webgpu, grow: (m) => {
      if (m.type === 'layers') foliageLayers().then((layers) => hear({ type: 'layers', layers })); else worker.current?.postMessage(m);
    } }));
    return () => { stage.current = null; clearTimeout(timer); worker.current?.terminate(); s.dispose(); };
  }, [worker, webgpu, invalidate]);
  useFrame(({ camera, clock }) => {
    stage.current?.frame({
      camera, loaded, tier: useGameStore.getState().qualityTier, key: skyFrameRef.current.keyDir,
      now: clock.elapsedTime, time: clock.elapsedTime,
    });
  });
  return <group ref={group} name="forest" />;
}
