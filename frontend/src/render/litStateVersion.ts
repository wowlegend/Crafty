import type { Mesh, Object3D, WebGLProperties } from 'three';

/**
 * PURE. The newest lights-state version that any lit material in `scene` was drawn under, from three's WebGL renderer
 * properties (`gl.properties`); null when there is no WebGL renderer to read (the WebGPU renderer keeps no such record).
 *
 * three r187 (renderers/webgl/WebGLLights.js) bumps a lights state's `version` from one module-wide counter whenever the
 * scene's light STRUCTURE changes (the number of point, spot, directional, hemisphere or shadowed lights), and
 * WebGLRenderer re-links every lit material whose recorded `lightsStateVersion` differs (setProgram, needsLights). So
 * this number moves exactly when lit shaders must re-link for a light count, and it never moves back: a raw light that
 * mounts and unmounts between two reads still leaves it higher. renderer.info.programs cannot say that much: it counts
 * every live program, so any effect that builds and disposes its own material moves it by one or two
 * (115 -> 116 and 101 -> 103 with five point lights throughout; tests/e2e/gl-churn.spec.js reads this one).
 *
 * `properties.has` is read before `get`, because WebGLProperties.get creates an entry for an object it has not seen.
 */
export function litStateVersion(scene: Object3D | null | undefined, properties: Pick<WebGLProperties, 'has' | 'get'> | null | undefined): number | null {
  if (!scene || !properties || typeof properties.get !== 'function' || typeof properties.has !== 'function') return null;
  let v: number | null = null;
  scene.traverse((o) => {
    const m = (o as Partial<Mesh>).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      if (!mat || !properties.has(mat)) continue;
      const p = properties.get(mat) as { needsLights?: boolean; lightsStateVersion?: number };
      const drawn = p.lightsStateVersion ?? NaN;
      if (p.needsLights && Number.isFinite(drawn) && (v === null || drawn > v)) v = drawn;
    }
  });
  return v;
}
