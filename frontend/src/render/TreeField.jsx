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
import { SLOT_RETRIES, SLOT_RETRY_MS } from '../ui/panels/lazyPanels.js';

/** How far off a great tree is drawn, metres, and how far the player walks before they are looked for again. */
const GREAT_SIGHT = 1100;
const GREAT_STEP = 48;

/** The forest, its shapes and its meshes, driven once a frame. `grow(message)` asks the worker; `told` hears it. */
export function createTreeStage({ group, webgpu, grow }) {
  const forest = createForest();
  const shapes = new Map(); // shape -> its three grown levels, null while the worker grows it
  const meshes = new Map(); // draw key -> mesh
  let painter = null, looked = null, dealt = [];
  grow({ type: 'layers' });

  /** A shape's three levels, asked for the first time one is wanted. */
  function grownOf(shape) {
    if (!shapes.has(shape)) {
      shapes.set(shape, null);
      const [kind, variant] = shape.split('-');
      grow({ type: 'shape', kind, variant: Number(variant) });
      // A bare tree that is to come into leaf (missions/mend) has its leaves grown before they are asked for.
      if (kind === 'coralbare') grownOf(`coral-${variant}`);
    }
    return shapes.get(shape);
  }

  function meshOf(d) {
    let mesh = meshes.get(d.key);
    if (mesh) return mesh;
    const grown = grownOf(d.shape);
    if (!grown || !painter) return null;
    mesh = painter.mesh(grown[d.level], d.shadow);
    mesh.name = `trees-${d.key}`;
    mesh.frustumCulled = false; // the forest has already asked the view about every tree
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 1 + d.level; // after the land and the near trees first: what they hide is not shaded
    meshes.set(d.key, mesh);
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
      if (message.type === 'layers') {
        painter = treePainter(message.layers, webgpu, (l) => foliageTextures(l, useGameStore.getState().qualityTier));
        if (painter.meshes) group.add(...painter.meshes);
      }
      else shapes.set(message.shape, message.grown);
    },
    frame({ camera, loaded, tier, key, now, time }) {
      const changed = forest.sync(loaded);
      const { x, z } = camera.position, seed = getClimateSeed();
      if (changed || !looked || looked.seed !== seed || Math.hypot(looked.x - x, looked.z - z) > GREAT_STEP) {
        looked = { x, z, seed };
        forest.setGreats(greatTreesAround(seed, x, z, GREAT_SIGHT), TREE_KIND.great);
      }
      const cast = forest.deal(camera, key, LEVEL_AT[tier] ?? LEVEL_AT.low, now);
      let grew = false;
      if (dealt.length !== forest.draws.size) dealt = [...forest.draws.values()];
      if (painter?.all) grew = painter.all(dealt, grownOf);
      else for (const d of dealt) {
        if (d.shadow && painter?.casts === 'itself') continue;
        const had = meshes.has(d.key);
        if (d.count === 0 && !had) continue;
        const mesh = meshOf(d);
        if (!mesh) continue;
        grew ||= !had;
        painter.fill(mesh, d);
      }
      if (painter?.uniforms) {
        painter.uniforms.time.value = time;
        painter.uniforms.tick.value = (painter.uniforms.tick.value + 1) % 64;
      }
      if (cast || grew) markShadowCastersChanged();
    },
    dispose() {
      for (const mesh of meshes.values()) { group.remove(mesh); mesh.geometry.dispose(); }
      meshes.clear();
      if (painter?.meshes) group.remove(...painter.meshes);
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
