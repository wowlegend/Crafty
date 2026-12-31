// friendRod.ts: a friend with a line out, as the others see them: the same rod in the same two hands, and a line to a float on the water
// ahead of them. Their page says only that it is out and whether a fish is on it (net/codec.ts), so the rest is made up here.
import * as THREE from 'three';
import { RodArms, type RodHold } from '../fight/rodArms.ts';
import { seaFaceAt } from '../world/seaFace.ts';
import { Rod } from './rod.ts';

interface Angler { root: THREE.Object3D; fistL: THREE.Object3D; fistR: THREE.Object3D; clasp(left: number): void; stow: { home(): void } }
const CAST_M = 9, FLICK_S = 0.2;
const _tip = new THREE.Vector3(), _float = new THREE.Vector3(), _pull = new THREE.Vector3();

export class FriendRod {
  /** The line and the float, in the world. */
  readonly air = new THREE.Group();
  private readonly hold: RodHold = { rod: 0, swing: 1.5, bend: 0, turn: 0, shows: false, cast: null };
  private readonly rod: Rod;
  private readonly arms: RodArms;
  private readonly line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#F4F1E6' }));
  private readonly float = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshLambertMaterial({ color: '#FF5A2E' }));
  /** Seconds since it was taken out. */
  private out = 0;

  private readonly hero: Angler;

  constructor(hero: Angler) {
    this.hero = hero;
    hero.stow.home(); // the arms are measured with the fists in the hands
    this.rod = new Rod((m) => m, 1.8);
    this.arms = new RodArms(hero.root, { L: hero.fistL, R: hero.fistR });
    hero.fistR.add(this.rod.group);
    this.air.add(this.line, this.float);
    this.air.visible = false;
  }

  /** After the body is posed. `told`: 0 put away, 1 out, 2 a fish on it. `yaw`: which way they look, as a camera turns. `to`: where the line leads, when their page says. */
  step(told: number, body: THREE.Object3D, yaw: number, dt: number, to: { x: number; z: number } | null = null) {
    const h = this.hold, fish = told === 2;
    if (told && !h.rod) { h.swing = 1.5; this.out = 0; }
    this.out += dt;
    h.cast = told ? { phase: fish ? 'fight' : 'wait' } : null;
    h.rod = told ? Math.min(1, h.rod + dt / 0.16) : Math.max(0, h.rod - dt / 0.22);
    const k = 1 - Math.exp(-dt * 9), t = this.out;
    h.swing += ((t < FLICK_S ? 1.6 : fish ? 0.82 + 0.12 * Math.sin(t * 3) : 0.5 + 0.02 * Math.sin(t * 1.4)) - h.swing) * k;
    h.bend += ((fish ? 0.5 + 0.12 * Math.sin(t * 5) : 0.08) - h.bend) * k;
    if (fish) h.turn += dt * 9;
    this.rod.group.visible = h.rod > 0;
    this.air.visible = !!told && t > FLICK_S * 2;
    if (!this.arms.lay(body, dt, h)) return;
    this.hero.clasp(this.arms.second);
    const at = body.getWorldPosition(_float), sway = fish ? 0.12 * Math.sin(t * 1.7) : 0;
    if (to) at.set(to.x, 0, to.z); else at.set(at.x - Math.sin(yaw + sway) * CAST_M, 0, at.z - Math.cos(yaw + sway) * CAST_M);
    at.y = seaFaceAt(at.x, at.z) + 0.03 - (fish ? 0.12 : 0);
    this.rod.bend(h.bend, _pull.subVectors(at, this.rod.group.getWorldPosition(_tip)), h.turn);
    this.rod.group.localToWorld(_tip.copy(this.rod.tip));
    this.float.position.copy(at);
    this.line.position.copy(_tip).add(at).multiplyScalar(0.5);
    this.line.lookAt(at);
    this.line.scale.z = _tip.distanceTo(at);
  }

  dispose() {
    this.rod.dispose();
    this.air.removeFromParent();
    for (const m of [this.line, this.float]) { m.geometry.dispose(); m.material.dispose(); }
  }
}
