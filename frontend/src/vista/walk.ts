import type { Floor, View } from './engine.ts';

type V3 = [number, number, number];
/** Where Blender stood for its pictures: place, what it looked at, lens in millimetres on a 36 mm film. */
export const PLACES: { name: string; label: string; from: V3; to: V3; lens: number }[] = [
  { name: 'hero', label: 'The meadow', from: [0.1, 1.4147, 6.6], to: [0.12, 1.9447, -3.0], lens: 28 },
  { name: 'wolf', label: 'Hound', from: [-0.55, 1.35, 3.6], to: [-1.28, 1.13, 1.5], lens: 52 },
  { name: 'giant', label: 'Giant', from: [0.75, 1.75, 1.1], to: [1.75, 2.28, -2.6], lens: 50 },
  { name: 'path', label: 'Path', from: [0.55, 0.5157, 3.6], to: [-1.4, 1.5, -5.0], lens: 26 },
  { name: 'right', label: 'Far side', from: [4.3, 1.7125, 2.6], to: [-3.6, 2.4, -8.0], lens: 28 },
  { name: 'oak', label: 'Under the oak', from: [-5.6, 1.694, -1.4], to: [2.0, 1.9, -3.4], lens: 28 },
  { name: 'up', label: 'Treetops', from: [-6.6, 1.7354, -4.6], to: [-8.2, 5.6, -8.4], lens: 24 },
];
const EYE = 1.6;

/** The height of the ground, from the finest of the light's maps that reaches there. */
export function groundAt(f: Floor, x: number, z: number): number {
  for (let l = 0; l < f.levels; l++) {
    const c = f.cell[l], u = (x - f.centre[0]) / c + f.n / 2 - 0.5, v = (z - f.centre[1]) / c + f.n / 2 - 0.5; if (u < 0 || v < 0 || u >= f.n - 1 || v >= f.n - 1) continue;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (p: number, q: number) => f.heights[(l * f.n + q) * f.n + p]; return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  }
  return 0;
}

/** First person: keys and a dragged mouse, or two thumbs. */
export class Walker {
  place = 0; private p: V3 = [0, 1.6, 0]; private yaw = 0; private pitch = 0; private fov = 1; private floor: Floor; private keys = new Set<string>(); private speed: [number, number] = [0, 0]; private lift = EYE; private wide = true; private pushed: [number, number] = [0, 0];
  constructor(on: HTMLElement, floor: Floor) {
    this.floor = floor; this.go(0); addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey) this.keys.add(e.code); }); addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    const fingers = new Map<number, { x: number; y: number; ox: number; oy: number; walks: boolean }>();
    on.addEventListener('pointerdown', (e) => { on.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, walks: e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 }); });
    on.addEventListener('pointermove', (e) => { const f = fingers.get(e.pointerId); if (!f) return; if (f.walks) { const c = (v: number) => Math.max(-1, Math.min(1, v / 60)); this.pushed = [c(e.clientX - f.ox), c(f.oy - e.clientY)]; } else { const k = (this.fov / innerHeight) * (e.pointerType === 'touch' ? 1.6 : 1.2); this.yaw += (e.clientX - f.x) * k; this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + (e.clientY - f.y) * k)); this.wide = false; } f.x = e.clientX; f.y = e.clientY; });
    const up = (e: PointerEvent) => { if (fingers.get(e.pointerId)?.walks) this.pushed = [0, 0]; fingers.delete(e.pointerId); }; on.addEventListener('pointerup', up); on.addEventListener('pointercancel', up);
  }
  /** Stands exactly where Blender stood. */
  go(i: number) {
    const q = PLACES[i]; if (!q) return; this.place = i; this.p = [...q.from]; const d: V3 = [q.to[0] - q.from[0], q.to[1] - q.from[1], q.to[2] - q.from[2]]; this.yaw = Math.atan2(-d[0], -d[2]); this.pitch = Math.atan2(d[1], Math.hypot(d[0], d[2])); this.fov = 2 * Math.atan(18 * 0.625 / q.lens); this.lift = this.p[1] - groundAt(this.floor, this.p[0], this.p[2]); this.speed = [0, 0]; this.wide = true;
  }
  step(dt: number) {
    const k = this.keys, has = (...c: string[]) => (c.some((q) => k.has(q)) ? 1 : 0); let x = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft') + this.pushed[0], z = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown') + this.pushed[1]; const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
    const top = has('ShiftLeft', 'ShiftRight') ? 5.5 : 2.2, e = 1 - Math.exp(-dt * 9), s = Math.sin(this.yaw), c = Math.cos(this.yaw), want: [number, number] = [(x * c - z * s) * top, (-x * s - z * c) * top]; this.speed[0] += (want[0] - this.speed[0]) * e; this.speed[1] += (want[1] - this.speed[1]) * e;
    if (Math.hypot(...this.speed) < 0.004) { this.speed = [0, 0]; return; }
    this.wide = false; this.p[0] = Math.max(-40, Math.min(40, this.p[0] + this.speed[0] * dt)); this.p[2] = Math.max(-45, Math.min(12, this.p[2] + this.speed[1] * dt)); this.lift += (EYE - this.lift) * (1 - Math.exp(-dt * 1.5)); const y = groundAt(this.floor, this.p[0], this.p[2]) + this.lift; this.p[1] += (y - this.p[1]) * (1 - Math.exp(-dt * 12));
  }
  /** Blender's pictures are eight by five. A window of another shape covers itself with them, and so does this. */
  view(aspect: number): View {
    const y = Math.sin(this.pitch), r = Math.cos(this.pitch), fov = aspect > 1.6 ? 2 * Math.atan(Math.tan(this.fov / 2) * 1.6 / aspect) : this.fov; void this.wide;
    return { eye: [...this.p], at: [this.p[0] - Math.sin(this.yaw) * r, this.p[1] + y, this.p[2] - Math.cos(this.yaw) * r], fov };
  }
}
