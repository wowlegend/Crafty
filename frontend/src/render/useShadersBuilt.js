import { useEffect, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';

/**
 * Whether the materials under `rootRef` are built yet. An authored body that appears mid-play mounts hidden, builds
 * its programs with the renderer's `compileAsync` against the scene's own lights (in parallel where the browser can),
 * then shows and calls `onReady`, so its caller can keep a stand-in drawn until then. Drawn at once, its first frame
 * would build them on the main thread, and a skinned lit program the scene has not compiled yet stalls a software GPU
 * for seconds. A renderer with no `compileAsync` shows it at once. `key` is what, when it changes, means new materials.
 */
export function useShadersBuilt(rootRef, key, onReady) {
  const { gl, camera, scene } = useThree();
  const [built, setBuilt] = useState(false);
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
    if (!root || typeof gl.compileAsync !== 'function') {
      done();
      return () => { live = false; };
    }
    // A microtask, so the children's own effects (an outline's hull) have mounted; compile() gathers the materials of
    // the whole subtree, hidden or not.
    Promise.resolve().then(() => gl.compileAsync(root, camera, scene)).then(done, done);
    return () => { live = false; };
  }, [key, gl, camera, scene, rootRef]);
  return built;
}
