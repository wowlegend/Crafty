// faceLens.ts: where the picture of the hero is taken from on the bag's page (game/faceView.ts). From before them, in good light and with room to stand back;
// turned so that they stand in the page's window, wherever on the screen that is.
import type { PerspectiveCamera } from 'three';
import { ownHero } from '../game/heroes.ts';
import { faceIs, faceView, type Window } from '../game/faceView.ts';
import { layLens, type Room } from '../fight/fightView.ts';
import { lookPast, MIDDLE } from '../render/seeThrough.ts';
import { sunDirRef } from '../render/mood.ts';

/** What the window must hold, metres: a hero with a crown on and a shield on the arm. */
const TALL = 2.2, WIDE = 1.35;
/** Over the soles, metres: the middle of that, and where the lens starts back from. */
const BELT = 1, FROM = 0.95;
/** What of them must not be behind a bank, over the soles, metres. */
const SHINS = 0.4;
/** How steeply it goes up as it goes back: over the grass, or over land that rises before them. */
const RISES = [0.24, 0.5];
/** How far off the lens would like to stand, for each metre that the picture is high at the hero: any nearer and they lean, out by its edge. And nearer than NEAREST there is no picture. */
const BACK = 1.25, FAR_MIN = 4, FAR_MAX = 8.5, NEAREST = 2;
const WAYS = 16;

export interface Lens { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }

/** How many metres the whole picture is high at the hero, when what the window must hold fills it. */
const high = (win: Window, aspect: number) => Math.max(TALL / win.h, WIDE / win.w / aspect);

/** PURE. A lens at `eye`, turned and opened so that what is at `mid` stands in the middle of `win`, and WIDE by TALL about it, times `size`, fills that. `aspect`: the whole picture's. */
export function lensOn(eye: { x: number; y: number; z: number }, mid: { x: number; y: number; z: number }, win: Window, aspect: number, size = 1): Lens {
  const dx = mid.x - eye.x, dy = mid.y - eye.y, dz = mid.z - eye.z, far = Math.hypot(dx, dy, dz);
  const cx = (2 * win.x + win.w - 1) * aspect, cy = 1 - 2 * win.y - win.h, half = high(win, aspect) * size / 2;
  // What is off the middle is as deep in the picture as the middle is only by the cosine of how far off it stands.
  const k = half / far, t = k / Math.sqrt(Math.max(0.35, 1 - k * k * (cx * cx + cy * cy))), a = cx * t, b = cy * t, long = Math.hypot(a, b, 1);
  const pitch = Math.asin(Math.max(-1, Math.min(1, (dy / far) * long / Math.hypot(1, b)))) - Math.atan(b);
  return { ...eye, pitch, yaw: Math.atan2(dx, dz) - Math.atan2(a, b * Math.sin(pitch) - Math.cos(pitch)), fov: Math.atan(t) * 360 / Math.PI };
}

/** PURE. The best of the ways round the hero for the lens to stand: with room, the sun behind it, low, and not far from where they look. `free`: metres of room that way; `hides`: whether a bank or a tree stands before their legs from so far off. */
export function bestWay(ahead: number, sun: { x: number; y: number; z: number }, want: number, free: (yaw: number, rise: number) => number, hides: (yaw: number, rise: number, far: number) => boolean = () => false): { yaw: number; rise: number; far: number } {
  let best = { yaw: ahead, rise: 0, far: 0 }, most = -Infinity;
  const across = Math.hypot(sun.x, sun.z) || 1;
  for (let i = 0; i < WAYS; i++) for (const rise of RISES) {
    const yaw = ahead + (i / WAYS) * Math.PI * 2, far = Math.min(want, free(yaw, rise));
    const lit = sun.y > 0 ? (Math.sin(yaw) * sun.x + Math.cos(yaw) * sun.z) / across : 0;
    const worth = (far / want) * 4 + lit * 0.9 + Math.cos(yaw - ahead) * 0.25 - rise * 3 - (far >= NEAREST && hides(yaw, rise, far) ? 1.5 : 0);
    if (worth > most) { most = worth; best = { yaw, rise, far }; }
  }
  return best;
}

let way: { yaw: number; rise: number; far: number; x: number; z: number; want: number } | null = null;

/** Lays the lens over what this frame's camera is, after seeFight. `at`: the hero's eye; `can`: they are on their own feet, in their own body. */
export function seeFace(camera: PerspectiveCamera, at: { x: number; y: number; z: number }, soles: number, ahead: number, can: boolean, room: Room) {
  const win = faceView.window;
  if (!win || !can) { way = null; faceIs(false); return; }
  // A child fills it as the others do: seen from lower, and with a longer lens.
  const { tall } = ownHero(), want = Math.max(FAR_MIN, Math.min(FAR_MAX, high(win, camera.aspect) * BACK)), mid = { x: at.x, y: soles + BELT * tall, z: at.z };
  // Looked for once, and again when a phone is turned over or what they stand on has carried them well away.
  if (!way || Math.abs(way.want - want) > 1 || Math.hypot(way.x - at.x, way.z - at.z) > 40) {
    const from = { x: at.x, y: soles + FROM, z: at.z }, shins = { x: 0, y: 0, z: 0 };
    way = { x: at.x, z: at.z, want, ...bestWay(ahead, sunDirRef.current, want, (yaw, rise) => room.sweep(from, { x: Math.sin(yaw) * Math.cos(rise), y: Math.sin(rise), z: Math.cos(yaw) * Math.cos(rise) }, FAR_MAX) ?? FAR_MAX, (yaw, rise, far) => {
      const flat = far * Math.cos(rise), y = FROM - SHINS + far * Math.sin(rise), long = Math.hypot(flat, y);
      shins.x = -Math.sin(yaw) * flat / long; shins.y = -y / long; shins.z = -Math.cos(yaw) * flat / long;
      const lens = { x: at.x + Math.sin(yaw) * flat, y: soles + SHINS + y, z: at.z + Math.cos(yaw) * flat };
      return room.sweep(lens, shins, long - 0.4) !== null || room.veiled(lens, shins, long - 0.6);
    }) };
  }
  if (way.far < NEAREST) { faceIs(false); return; }
  const far = Math.min(way.far, want), flat = far * Math.cos(way.rise), { lens } = faceView;
  lens.x = at.x + Math.sin(way.yaw) * flat; lens.y = soles + FROM + far * Math.sin(way.rise); lens.z = at.z + Math.cos(way.yaw) * flat;
  layLens(camera, lensOn(lens, mid, win, camera.aspect, (1 + 2 * tall) / 3));
  camera.updateMatrixWorld();
  lookPast(camera, at.x, soles + MIDDLE, at.z, 1);
  faceView.yaw = way.yaw + faceView.spun;
  faceIs(true);
}
