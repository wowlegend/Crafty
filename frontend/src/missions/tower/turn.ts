// turn.ts — the tower turned over, as the one player at this browser lives it. The body and the view go to the same place in
// the other copy (plan.ts), the view upside down there, so not one thing they see has moved; then the view rolls upright
// while they fall to what was the ceiling. With reduced motion on, the picture dims instead, and they stand on the new floor
// when it comes back. Pure but for `Veil`, which draws the dimming.
import { Quaternion, Vector3, type Camera } from 'three';

/** How long the view takes to roll upright, and how long the picture takes to dim and to come back with reduced motion. */
export const ROLL_MS = 900;
export const DIM_MS = 170, CLEAR_MS = 320;

const smooth = (k: number) => k * k * (3 - 2 * k);
/** What is left of the half turn `ms` after it, radians, or null once it is over. */
export const rollLeft = (ms: number, side: number): number | null => (ms >= ROLL_MS ? null : side * Math.PI * (1 - smooth(Math.max(0, ms) / ROLL_MS)));

const _q = new Quaternion(), _v = new Vector3();
/** Turn `camera` half round the level axis `axis` (a unit vector) through nothing: only its facing changes. */
export function turnView(camera: Camera, axis: { x: number; z: number }): void {
  camera.rotation.order = 'YXZ';
  camera.quaternion.premultiply(_q.set(axis.x, 0, axis.z, 0)).normalize();
}
/** Which way the view should roll back: the way it was turned, so it never doubles back on itself. */
export const rollSide = (camera: Camera): number => (camera.rotation.z < 0 ? -1 : 1);

/** A direction or an offset turned half round `axis`. */
export function turnVector(v: { x: number; y: number; z: number }, axis: { x: number; z: number }) {
  const along = 2 * (v.x * axis.x + v.z * axis.z);
  return _v.set(along * axis.x - v.x, -v.y, along * axis.z - v.z);
}

/** The dimming over the picture: a black sheet for reduced motion, soft dark edges that steady the eye for everyone else. */
export function makeVeil(host: HTMLElement | null) {
  if (!host) return { show() {} };
  let sheet: HTMLDivElement | null = null;
  return {
    /** `full` 0 to 1: how dark the whole picture is; `edge` 0 to 1: how dark its edges are. */
    show(full: number, edge: number) {
      if (full <= 0 && edge <= 0) { if (sheet) { sheet.remove(); sheet = null; } return; }
      if (!sheet) {
        sheet = host.ownerDocument.createElement('div');
        sheet.dataset.testid = 'tower-veil';
        sheet.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1';
        host.append(sheet);
      }
      sheet.style.background = full > 0 ? `rgba(8,6,14,${full.toFixed(3)})` : `radial-gradient(circle at 50% 50%, transparent 38%, rgba(8,6,14,${(edge * 0.8).toFixed(3)}) 88%)`;
    },
  };
}
