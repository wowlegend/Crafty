// goods.ts: the things themselves, as they lie on the ground: the bag's own models, thinned and painted on one picture (scripts/art/forge/drops.py),
// one instanced draw for each kind that is out. The file comes once the player is in the world, long before the first of them falls;
// until it is here a drop is its light alone.
import * as THREE from 'three';
import type { ItemName } from '../data/items.ts';
import type { ArmourSlot } from '../game/armour.ts';
import { getItemSlot } from '../game/equipment.ts';
import { isTrophy, type Trophy } from '../game/sets.ts';
import { firstBlow } from '../store/firstBlow.ts';
import { askAgain } from '../utils/askAgain.ts';
import { heldSky } from '../render/heldLook.ts';
import { installValueFloor } from '../render/valueFloor.ts';
import url from '../render/models/drops.glb?url';

const slugOf = (item: string) => item.toLowerCase().replaceAll("'", '').replaceAll(' ', '-');
/** What stands in for a thing with no model of its own here: a bundle. */
const BUNDLE = 'leather';
const slugs = new Map<string, string>();

const ROOM = 64; // game/xpOrbStepper.ts MAX_XP_ORBS: all of them may be coins
interface Kind { mesh: THREE.InstancedMesh; n: number }

export class Goods {
  readonly group = new THREE.Group();
  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private readonly kinds = new Map<string, Kind>();
  private material: THREE.MeshStandardMaterial | null = null;
  private gone = false;
  constructor() { this.group.name = 'drops-goods'; }

  /** Whether the models are here. */
  get ready() { return this.material !== null; }

  async fetch() {
    await firstBlow();
    const { loadModel } = await import('../render/modelLoader.ts');
    const { scene } = await askAgain(() => loadModel(url));
    if (this.gone) return;
    scene.updateMatrixWorld(true);
    let from: THREE.MeshStandardMaterial | null = null;
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      this.shapes.set(o.name, plain(mesh.geometry, mesh.matrixWorld));
      from = mesh.material;
    });
    if (!from) return;
    const m = (from as THREE.MeshStandardMaterial).clone();
    Object.assign(m, { envMap: heldSky(), emissiveIntensity: 1.1, name: 'drops' });
    this.material = installValueFloor(m, 0.3);
  }

  clear() { for (const k of this.kinds.values()) k.n = 0; for (const p of this.pieces.values()) if (p) p.visible = false; }
  /** A piece of a lord's suit is itself, plate for plate, and there is one of each at most. */
  private readonly pieces = new Map<Trophy, THREE.Mesh | null>();
  private piece(item: Trophy, at: THREE.Matrix4) {
    const mesh = this.pieces.get(item);
    if (mesh) { mesh.matrix.copy(at); mesh.visible = true; return true; }
    if (mesh === undefined) {
      this.pieces.set(item, null);
      void import('../render/armour.ts').then(async ({ pieceAlone }) => {
        const made = await pieceAlone(item, getItemSlot(item) as ArmourSlot);
        if (!made || this.gone) { made?.geometry.dispose(); return; }
        const m = made.material.clone();
        Object.assign(m, { envMap: heldSky(), emissiveIntensity: made.glow, vertexColors: !!made.geometry.getAttribute('color'), name: 'drops' });
        const own = new THREE.Mesh(made.geometry, installValueFloor(m, 0.3));
        own.name = `drop-${slugOf(item)}`; own.matrixAutoUpdate = false; own.receiveShadow = true; own.frustumCulled = false; own.visible = false;
        this.group.add(own); this.pieces.set(item, own);
      }, () => {});
    }
    return false;
  }
  /** Lays one out this frame. */
  put(item: ItemName | 'Coin', at: THREE.Matrix4) {
    if (isTrophy(item) && this.piece(item, at)) return;
    if (!this.material) return;
    let slug = slugs.get(item);
    if (slug === undefined) { slug = slugOf(item); if (!this.shapes.has(slug)) slug = BUNDLE; slugs.set(item, slug); }
    let kind = this.kinds.get(slug);
    if (!kind) {
      const shape = this.shapes.get(slug);
      if (!shape) return;
      const mesh = new THREE.InstancedMesh(shape, this.material, ROOM);
      mesh.name = `drop-${slug}`;
      mesh.frustumCulled = false;
      // It casts none: one that did had the sun's whole shadow map drawn again for as long as anything lay there.
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.kinds.set(slug, kind = { mesh, n: 0 });
    }
    if (kind.n < ROOM) kind.mesh.setMatrixAt(kind.n++, at);
  }
  send() {
    for (const { mesh, n } of this.kinds.values()) {
      mesh.visible = n > 0;
      mesh.count = n;
      if (n) { mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true; }
    }
  }
  dispose() {
    this.gone = true;
    for (const { mesh } of this.kinds.values()) mesh.dispose();
    for (const p of this.pieces.values()) if (p) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); }
    for (const g of this.shapes.values()) g.dispose();
    const m = this.material;
    if (m) { for (const map of [m.map, m.roughnessMap, m.emissiveMap]) map?.dispose(); m.dispose(); }
  }
}

/** The file keeps places as whole numbers and a scale; many of one shape are laid by matrices of their own, so the scale goes into the shape. */
function plain(from: THREE.BufferGeometry, by: THREE.Matrix4) {
  const g = new THREE.BufferGeometry(), at = from.getAttribute('position'), p = new Float32Array(at.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) v.fromBufferAttribute(at, i).applyMatrix4(by).toArray(p, i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const n = from.getAttribute('normal'), t = from.getAttribute('uv');
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from({ length: n.count * 3 }, (_, i) => n.getComponent(Math.floor(i / 3), i % 3)), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: t.count * 2 }, (_, i) => t.getComponent(Math.floor(i / 2), i % 2)), 2));
  g.setIndex(from.index!.clone());
  return g;
}
