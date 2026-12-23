import { useEffect, useRef, useState, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import type { Object3D } from 'three';

// The models whose bodies have built once on this page. A body of one of them is drawn at once: its programs are
// already linked, and the stand-in a caller would draw meanwhile is itself a program to link and, when it unmounts,
// to release, which churns renderer.info.programs each time a mob of that model comes into view.
const builtModels = new WeakSet<object>();

/** Whether a body of `model` (its gltf) has built its shaders on this page already. */
export function shadersBuiltBefore(model: object | null | undefined) {
  return !!model && builtModels.has(model);
}

/**
 * Whether the materials under `rootRef` are built yet. An authored body that appears mid-play mounts hidden, builds
 * its programs with the renderer's `compileAsync` against the scene's own lights (in parallel where the browser can),
 * then shows and calls `onReady`, so its caller can keep a stand-in drawn until then. Drawn at once, its first frame
 * would build them on the main thread, and a skinned lit program the scene has not compiled yet stalls a software GPU
 * for seconds. A renderer with no `compileAsync` shows it at once, and so does WebGPURenderer: a program is built for the
 * targets it draws into, so compiled from here it would be one for the bare canvas, thrown away; render/stagedDraws.ts keeps
 * what is new out of the picture until its own is ready. `key` is what, when it changes, means new materials.
 * `model` (the body's gltf), once one of its bodies has built, draws the next at once.
 */
export function useShadersBuilt(rootRef: RefObject<Object3D | null>, key: unknown, onReady?: (() => void) | null, model: object | null = null) {
  const { gl, camera, scene } = useThree();
  const [built, setBuilt] = useState(() => shadersBuiltBefore(model));
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    let live = true;
    const done = () => {
      if (!live) return;
      setBuilt(true);
      readyRef.current?.();
    };
    const root = rootRef.current;
    if (!root || typeof gl.compileAsync !== 'function' || gl.isWebGPURenderer || shadersBuiltBefore(model)) {
      done();
      return () => { live = false; };
    }
    // A microtask, so the children's own effects (an outline's hull) have mounted; compile() gathers the materials of
    // the whole subtree, hidden or not.
    Promise.resolve().then(() => gl.compileAsync(root, camera, scene))
      .then(() => { if (model) builtModels.add(model); done(); }, done);
    return () => { live = false; };
  }, [key, gl, camera, scene, rootRef, model]);
  return built;
}
