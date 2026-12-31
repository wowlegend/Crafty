// oneWalk.ts — a frame draws the world several times over: its solid surfaces, its see-through ones, and a map for each reach of the sun's shadow. three walks
// through everything in the world for each, thousands of joints and groups that draw nothing among it. Nothing comes, goes or moves between those draws, so the
// first walk writes down what can be drawn and the others go by that: the sun's by what casts a shadow, and the see-through surfaces are found already.
import { StandardDrawingPipeline } from 'three/webgpu';
import { Object3D, Vector4, type BufferGeometry, type Camera, type Material, type Matrix4 } from 'three';
import { lookOver } from './shadowCasters.ts';

/** three's list of what a draw found; its types leave it out. */
interface RenderList { pushLight(light: Object3D): void }
type Clip = Parameters<StandardDrawingPipeline['project']>[4];
interface Thing extends Object3D {
  isGroup?: boolean; isLOD?: boolean; isLight?: boolean; isSprite?: boolean; isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isBundleGroup?: boolean; isClippingGroup?: boolean;
  geometry: BufferGeometry; material: Material | Material[];
}
const _at = new Vector4();

const { updateMatrixWorld: plain } = Object3D.prototype;
/** How a thing was placed when its matrix was last made of that, with some of the matrix itself, and under what: most of a village never moves again, and
 *  three makes both of its matrices anew in every frame. */
const stood = Symbol('stood'), under = Symbol('under');
type Placed = Object3D & { [stood]?: Float64Array; [under]?: Object3D | null };
function place(it: Placed) {
  const { position: p, quaternion: q, scale: s, matrix: { elements: e } } = it;
  let w = it[stood];
  if (w && it[under] === it.parent && w[0] === p.x && w[1] === p.y && w[2] === p.z && w[3] === q.x && w[4] === q.y && w[5] === q.z && w[6] === q.w && w[7] === s.x && w[8] === s.y && w[9] === s.z
    && e[12] === p.x && e[13] === p.y && e[14] === p.z && e[0] === w[10] && e[5] === w[11] && e[8] === w[12]) return;
  w ??= it[stood] = new Float64Array(13);
  w[0] = p.x; w[1] = p.y; w[2] = p.z; w[3] = q.x; w[4] = q.y; w[5] = q.z; w[6] = q.w; w[7] = s.x; w[8] = s.y; w[9] = s.z;
  it[under] = it.parent;
  it.updateMatrix();
  w[10] = e[0]!; w[11] = e[5]!; w[12] = e[8]!;
}
/** Where everything in the world stands, as three's own `updateMatrixWorld` has it, but for what is in something hidden: two thirds of a village are the joints of
 *  bodies that the crowd draws (render/crowd.ts). The hidden thing itself is told, and what is in it once it is seen again. */
export function settle(it: Object3D, force = false) {
  if (it.matrixAutoUpdate) place(it);
  if (it.matrixWorldNeedsUpdate || force) {
    if (it.matrixWorldAutoUpdate) { if (it.parent === null) it.matrixWorld.copy(it.matrix); else it.matrixWorld.multiplyMatrices(it.parent.matrixWorld, it.matrix); }
    it.matrixWorldNeedsUpdate = !it.visible;
    force = true;
  }
  if (!it.visible) return;
  const { children } = it;
  for (let i = 0; i < children.length; i++) { const child = children[i]!; if (child.updateMatrixWorld === plain) settle(child, force); else child.updateMatrixWorld(force); }
}

export class OneWalk extends StandardDrawingPipeline {
  /** The world whose frame is open, and whether it has been walked. */
  private world: Object3D | null = null;
  private walked = false;
  /** What draws or shines, each with the order its group gave it. */
  private readonly things: Thing[] = [];
  private readonly orders: number[] = [];
  /** The camera of the first walk, and the list it filled. */
  private eye: Camera | null = null;
  private full: RenderList | null = null;
  private same = false;

  /** From here to `close` nothing in `world` comes, goes or moves. */
  open(world: Object3D) { this.world = world; this.walked = this.same = false; }
  close() { this.world = this.eye = this.full = null; this.same = false; }
  /** The next draw is of what the first one found, for the same camera. */
  again() { this.same = this.walked; }

  // It is finished again all the same: that says which lights the world has, and a map of the sun's has said it since, by a list of its own that is emptied sooner.
  override beginRenderList(list: RenderList) { if (!this.same || list !== this.full) super.beginRenderList(list); }

  override project(object: Object3D, camera: Camera, order: number, list: RenderList, clip: Clip) {
    if (object !== this.world) { super.project(object, camera, order, list, clip); return; }
    if (this.same && list === this.full) return;
    const { things, orders } = this;
    if (!this.walked) {
      things.length = orders.length = 0;
      this.walk(object as Thing, order);
      this.walked = true;
      lookOver(things);
      this.eye = camera;
      this.full = list;
    }
    const casts = camera !== this.eye;
    for (let i = 0; i < things.length; i++) {
      const it = things[i]!;
      if (it.isLight) { if (it.layers.test(camera.layers)) list.pushLight(it); }
      else if ((!casts || it.castShadow) && it.layers.test(camera.layers) && !this.isCulled(it, camera)) this.put(it, orders[i]!, list, clip);
    }
  }

  private walk(it: Thing, order: number) {
    if (!it.visible) return;
    if (it.isLOD || it.isBundleGroup || it.isClippingGroup) throw new Error(`oneWalk.ts knows no ${it.type}: teach it, or draw it another way`);
    if (it.isGroup) order = it.renderOrder;
    else if (it.isLight || it.isMesh || it.isLine || it.isPoints || it.isSprite) { this.things.push(it); this.orders.push(order); }
    const { children } = it;
    for (let i = 0; i < children.length; i++) this.walk(children[i] as Thing, order);
  }

  private put(it: Thing, order: number, list: RenderList, clip: Clip) {
    const { geometry, material } = it;
    if (it.isSprite) _at.setFromMatrixPosition(it.matrixWorld);
    else {
      if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      _at.copy(geometry.boundingSphere!.center as unknown as Vector4).applyMatrix4(it.matrixWorld);
    }
    _at.applyMatrix4(this._projScreenMatrix as Matrix4);
    if (!Array.isArray(material)) { if (material.visible) this.pushRenderItem(list, it, geometry, material, order, _at.z, null, clip); return; }
    for (const part of geometry.groups) {
      const m = material[part.materialIndex!];
      if (m?.visible) this.pushRenderItem(list, it, geometry, m, order, _at.z, part, clip);
    }
  }
}
