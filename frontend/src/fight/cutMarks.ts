// cutMarks.ts: the line a blade leaves on whom it cut: white where the edge went, then the weapon's own colour, and gone in under a second. It goes with the
// body it is on. A claw's are three side by side.
import * as THREE from 'three';
import { BOSS_TARGET_ID, bossCombat } from '../game/bossCombat.ts';
import type { Stand } from './contact.ts';
import type { Fighter } from './fighter.ts';
import type { RGB } from './gather.ts';
import { GLOW, LENS, type Quads } from './quads.ts';
import type { Blow } from './types.ts';

const MOST = 14;
interface Mark { to: Fighter; x: number; y: number; z: number; a: THREE.Vector3; long: number; aside: number; age: number; life: number; r: number; g: number; b: number }
const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _w = new THREE.Vector3();

const DRAGON = { x: 0, y: 0, z: 0, yaw: 0 };
/** Where the body stands that a mark is fast to. The dragon as a fighter is put, every frame, at whichever limb is nearest to the hero (dragonFoe.ts): a mark kept
 *  from there would go over it as the hero goes round it. */
const bodyOf = (f: Fighter): Stand => (f.id === BOSS_TARGET_ID ? Object.assign(DRAGON, { x: bossCombat.position.x, y: bossCombat.position.y, z: bossCombat.position.z, yaw: bossCombat.yaw }) : f);

export class CutMarks {
  private readonly all: Mark[] = [];
  /** `blow` went through `to`: `long`, m from its middle to its end; `glow`, the light it leaves. */
  add(to: Fighter, { at, dir, kind }: Blow, long: number, glow: RGB) {
    const on = bodyOf(to), c = Math.cos(on.yaw), s = Math.sin(on.yaw), x = at.x - on.x, z = at.z - on.z, claw = kind === 'claw';
    // In the body's own frame, so that it turns with it.
    const a = new THREE.Vector3(dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c).normalize();
    for (let i = claw ? -1 : 0; i <= (claw ? 1 : 0); i++) {
      if (this.all.length >= MOST) this.all.shift();
      this.all.push({ to, x: x * c - z * s, y: at.y - on.y, z: x * s + z * c, a, long: long * (claw ? 1.5 : 1) * (i ? 0.8 : 1), aside: i * long * 0.52, age: claw ? -0.02 * (i + 1) : 0, life: claw ? 0.42 : 0.75, r: glow[0], g: glow[1], b: glow[2] });
    }
  }
  step(dt: number, light: Quads, eye: THREE.Vector3) {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const m = this.all[i], { to } = m, t = Math.max(0, m.age / m.life);
      m.age += dt * (to.dead ? 2.2 : 1);
      if (t >= 1) { this.all.splice(i, 1); continue; }
      const on = bodyOf(to), c = Math.cos(on.yaw), s = Math.sin(on.yaw);
      _p.set(on.x + m.x * c + m.z * s, on.y + m.y, on.z - m.x * s + m.z * c);
      _a.set(m.a.x * c + m.a.z * s, m.a.y, -m.a.x * s + m.a.z * c);
      _n.subVectors(eye, _p); _p.addScaledVector(_n.normalize(), 0.14); // before the body, and not in it
      _b.crossVectors(_n, _a).normalize();
      _p.addScaledVector(_b, m.aside);
      // It opens at once and closes from its ends.
      const open = Math.min(1, 0.4 + t * 9) * (1 - 0.45 * t * t), hot = Math.max(0, 1 - t * 3.2), fade = (1 - t) ** 1.2;
      _w.copy(_a).multiplyScalar(m.long * open);
      light.add(_p.x, _p.y, _p.z, _w, _n.copy(_b).multiplyScalar(0.075 * (1 - 0.5 * t)), GLOW, m.r * 0.9 * fade, m.g * 0.9 * fade, m.b * 0.9 * fade, 0.8);
      light.add(_p.x, _p.y, _p.z, _w, _n.copy(_b).multiplyScalar(0.05 * (1 - 0.6 * t)), LENS, (m.r * 1.6 + 2.4 * hot) * fade, (m.g * 1.6 + 2.4 * hot) * fade, (m.b * 1.6 + 2.4 * hot) * fade, 1);
    }
  }
}
