// crowd.ts — a night's monsters and a village's people in one draw for each kind of body. Each was a mesh of its own: its bones
// a picture to send, its material a card to check, its shape drawn again for each of the sun's maps. Here every body's bones and
// what the fight writes on it go into one buffer, sent once a frame, and a kind draws all of its bodies at once
// (crowdNodeMaterial.ts reads them). The meshes the game made stay where they were, unseen, as what the fight writes on.
import { BufferAttribute, DataTexture, Frustum, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, Sphere, SRGBColorSpace, type Camera, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { RimUniforms } from './characterStyle.ts';
import { BODIES, BODY, BONES, BONES_AT, CrowdNodeMaterial, THIN_AT, crowdNumbers } from './crowdNodeMaterial.ts';
import { crowdMembers, type CrowdMember } from './crowdMembers.ts';
import { drawPiece, type PiecedMesh, type Shape } from './pieces.ts';
import { MobRealNodeMaterial } from './mobNodeMaterials.ts';
import { crowdBody } from './shadowCasters.ts';

/** How wide the ball round it has to be in the picture, in its pixels, for a body to be drawn as it was sculpted and not from its
 *  far copy: a grown man at some twenty metres on a small screen. */
const NEAR_PX = 60;
/** The first bodies of a visit leave a mark in the page's own list of times: tests/phone/first-visit.mjs says when the people came. */
const MET = 24;

/** The glow map of a body that has none, so that it is drawn by the same program as one that has: a card takes over half a second to build another. */
const WHITE = new DataTexture(new Uint8Array(4).fill(255));
Object.assign(WHITE, { colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, needsUpdate: true });

/** What each mesh was seen by before the crowd took it in. */
const layers = new WeakMap<Object3D, number>();

/** A body's place in the buffer. */
interface Placed { m: CrowdMember; kind: Kind; at: number; frame: number; sphere: Sphere; near: boolean }
interface Kind { seen: PiecedMesh; cast: PiecedMesh; near: Shape; far: Shape; placed: Placed[]; first: number }

const _view = new Matrix4(), _frustum = new Frustum(), _stand = new Matrix4();
const isStill = ({ elements: e }: Matrix4) => e.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-6);

function piece(geometry: InstancedBufferGeometry, material: CrowdNodeMaterial): PiecedMesh {
  const mesh = new Mesh(geometry, material) as unknown as PiecedMesh;
  mesh.pieces = { count: 0, list: new Uint32Array(5 * 16) };
  mesh.frustumCulled = false; // what is listed is in view
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  return mesh;
}

export class Crowd {
  private readonly scene: Scene;
  private readonly kinds = new Map<object, Map<object, Kind>>(); // by shape, then by the glTF's material
  private readonly held = new Map<CrowdMember, Placed>();
  private frame = 0;
  private met = 0;
  /** Whether the last frame's bones went to the card: with nobody in the picture nothing asks for them. */
  private sent = false;

  constructor(scene: Scene) { this.scene = scene; }

  private kindOf({ mesh, like }: CrowdMember): Kind {
    const { geometry } = mesh, material = mesh.material as MeshStandardMaterial;
    let by = this.kinds.get(geometry);
    if (!by) this.kinds.set(geometry, by = new Map());
    let kind = by.get(like);
    if (kind) return kind;
    const shape = new InstancedBufferGeometry(), ranges = geometry.userData.ranges as { near: [number, number]; far: [number, number] } | undefined;
    for (const name of Object.keys(geometry.attributes)) shape.setAttribute(name, geometry.attributes[name]!);
    // One without a colour of its own wears white, and one without fur is asked for its tufts' ends all the same: they share the others' program.
    if (!shape.attributes.color) shape.setAttribute('color', new BufferAttribute(new Uint16Array(geometry.attributes.position!.count * 4).fill(65535), 4, true));
    shape.setIndex(geometry.index);
    shape.instanceCount = 0; // three itself draws none of it (pieces.ts)
    const worn = new CrowdNodeMaterial();
    for (const k of ['map', 'normalMap', 'aoMap', 'aoMapIntensity', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'side', 'alphaTest', 'vertexColors', 'roughness', 'metalness'] as const) (worn as unknown as Record<string, unknown>)[k] = material[k];
    worn.emissiveMap ??= WHITE;
    worn.vertexColors = true;
    worn.alphaTest ||= 0.01;
    worn.normalScale.copy(material.normalScale);
    worn.emissive.set(1, 1, 1);
    const near = ranges?.near ?? [0, geometry.index!.count], far = ranges?.far ?? near;
    kind = {
      seen: piece(shape, worn), cast: piece(shape, worn), placed: [], first: 0,
      near: { first: near[0], count: near[1], base: 0 }, far: { first: far[0], count: far[1], base: 0 },
    };
    kind.seen.name = `crowd ${mesh.name}`;
    kind.cast.name = `crowd shadow ${mesh.name}`;
    kind.cast.castsOnly = kind.cast.castShadow = true;
    // Each of the sun's maps sees its own part of the crowd.
    const { cast } = kind, mine = kind;
    cast.onBeforeShadow = (_r, _o, _c, sun) => { this.list(mine, sun, true); };
    this.scene.add(kind.seen, cast);
    by.set(like, kind);
    return kind;
  }

  /** Whether `m` can be drawn with the others: it stands in this scene, in the realistic body's own material. */
  private takes({ mesh, root }: CrowdMember): boolean {
    const { material } = mesh;
    if (!(material instanceof MobRealNodeMaterial) || material.transparent || !mesh.geometry.index || !isStill(mesh.bindMatrix)) return false;
    let top: Object3D = root;
    while (top.parent) top = top.parent;
    return top === this.scene;
  }

  private drop(m: CrowdMember) {
    this.held.delete(m);
    m.mesh.layers.mask = layers.get(m.mesh) ?? 1;
  }

  /** Before the world is drawn, once everything in it stands where it does. `tall`: how many pixels the picture of it has, top to bottom. */
  gather(camera: Camera, tall: number) {
    const { held } = this, now = ++this.frame, data = crowdNumbers.array as Float32Array;
    for (const m of held.keys()) if (!crowdMembers.has(m)) this.drop(m);
    for (const by of this.kinds.values()) for (const kind of by.values()) kind.placed.length = 0;
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const px = tall / (2 * Math.tan(((camera as PerspectiveCamera).fov ?? 60) * Math.PI / 360)), e = camera.matrixWorld.elements;
    let bones = 0, bodies = 0;
    for (const m of crowdMembers) {
      const { mesh, root } = m, n = mesh.skeleton.bones.length;
      let mine = held.get(m);
      if (!this.takes(m) || bodies >= BODIES || bones + n > BONES) { if (mine) this.drop(m); continue; }
      if (!mine) {
        held.set(m, mine = { m, kind: this.kindOf(m), at: 0, frame: -1, sphere: new Sphere(), near: true });
        if (mesh.layers.mask) layers.set(mesh, mesh.layers.mask);
        mesh.layers.mask = 0;
      }
      let shown = mesh.visible;
      for (let o: Object3D | null = root; o && shown; o = o.parent) shown = o.visible;
      if (!shown) continue;
      if (mine.frame < 0 && this.met < MET) { this.met += 1; performance.mark('a body'); }
      mine.sphere.copy(m.sphere).applyMatrix4(root.matrixWorld);
      const { center, radius } = mine.sphere, away = Math.hypot(center.x - e[12]!, center.y - e[13]!, center.z - e[14]!);
      // Its sphere is a generous one (CharacterBody): the body fills about half of it. It keeps the shape it has a little past the edge.
      mine.near = away < radius || (radius * px) / away > NEAR_PX * (mine.near ? 0.92 : 1.08);
      mine.kind.placed.push(mine);
      bodies += 1; bones += n;
    }
    // A kind's bodies lie together, the near ones first.
    const at = BONES_AT[now & 1]!, was = BONES_AT[(now & 1) ^ 1]!;
    let slot = 0, bone = 0, seen = false;
    for (const by of this.kinds.values()) for (const kind of by.values()) {
      const { placed } = kind;
      kind.first = slot;
      if (placed.length > 1) placed.sort((a, b) => Number(b.near) - Number(a.near));
      for (const p of placed) {
        const { mesh } = p.m, material = mesh.material as MeshStandardMaterial, rim = material.userData.rim as RimUniforms, o = slot * BODY * 4, before = this.sent && p.frame === now - 1 ? was + p.at * 3 : at + bone * 3;
        lay(data, (at + bone * 3) * 4, p.m);
        crowdBody(p, mesh.skeleton, data, (at + bone * 3) * 4, p.sphere.center);
        data[o] = at + bone * 3; data[o + 1] = before; data[o + 2] = 1 + rim.uFlash.value + THIN_AT * Math.round((mesh.userData.thin ?? 0) * THIN_AT); data[o + 3] = p.m.dye ?? 0;
        const edge = rim.uRimColor.value, { color, emissive, emissiveIntensity: k } = material;
        data[o + 4] = edge.r; data[o + 5] = edge.g; data[o + 6] = edge.b; data[o + 7] = rim.uRimStrength.value;
        data[o + 8] = color.r; data[o + 9] = color.g; data[o + 10] = color.b; data[o + 11] = rim.uRimPower.value;
        data[o + 12] = emissive.r * k; data[o + 13] = emissive.g * k; data[o + 14] = emissive.b * k; data[o + 15] = rim.uRimOwn.value;
        const { burnt = 0, ash } = mesh.userData;
        data[o + 16] = ash?.r ?? 0; data[o + 17] = ash?.g ?? 0; data[o + 18] = ash?.b ?? 0; data[o + 19] = burnt;
        p.at = bone; p.frame = now;
        bone += mesh.skeleton.bones.length;
        slot += 1;
      }
      this.list(kind, null, false);
      kind.seen.visible = kind.seen.pieces.count > 0;
      seen ||= kind.seen.visible;
      kind.cast.visible = placed.length > 0;
    }
    this.sent = seen;
    if (slot === 0) return;
    crowdNumbers.clearUpdateRanges();
    crowdNumbers.addUpdateRange(0, slot * BODY * 4);
    crowdNumbers.addUpdateRange(at * 4, bone * 12);
    crowdNumbers.needsUpdate = true;
  }

  /** What a kind draws, in the picture or in the map of `sun`: a run for all that lie together and are in view. */
  private list(kind: Kind, sun: Camera | null, shade: boolean) {
    const { placed, first, near, far } = kind, { pieces } = shade ? kind.cast : kind.seen;
    if (sun) _frustum.setFromProjectionMatrix(_view.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse), sun.coordinateSystem, sun.reversedDepth);
    pieces.count = 0;
    for (let i = 0, from = -1, shape = near; i <= placed.length; i++) {
      const p = placed[i], as = p && !shade && p.near ? near : far, seen = !!p && !(shade && p.m.mesh.userData.burnt > 0.5) && _frustum.intersectsSphere(p.sphere); // no whole shadow of what is mostly holes
      if (seen) p.m.seen();
      if (from >= 0 && (!seen || as !== shape)) { drawPiece(pieces, shape, first + from, i - from); from = -1; }
      if (seen && from < 0) { from = i; shape = as; }
    }
  }

  dispose() {
    for (const m of [...this.held.keys()]) this.drop(m);
    for (const by of this.kinds.values()) for (const { seen, cast } of by.values()) {
      this.scene.remove(seen, cast);
      seen.geometry.dispose();
      (seen.material as CrowdNodeMaterial).dispose();
    }
    this.kinds.clear();
  }
}

/** A body's bones from its bind to the world, as three rows each, from `o` on. */
function lay(out: Float32Array, o: number, { mesh, root }: CrowdMember) {
  const { skeleton } = mesh;
  skeleton.update();
  const B = skeleton.boneMatrices!, W = _stand.copy(root.matrixWorld).elements;
  const a = W[0]!, b = W[1]!, c = W[2]!, d = W[4]!, e = W[5]!, f = W[6]!, g = W[8]!, h = W[9]!, k = W[10]!, x = W[12]!, y = W[13]!, z = W[14]!;
  for (let i = 0, n = skeleton.bones.length * 16; i < n; i += 16, o += 12) {
    for (let col = 0; col < 4; col++) {
      const p = B[i + col * 4]!, q = B[i + col * 4 + 1]!, r = B[i + col * 4 + 2]!, one = col === 3 ? 1 : 0;
      out[o + col] = a * p + d * q + g * r + one * x;
      out[o + 4 + col] = b * p + e * q + h * r + one * y;
      out[o + 8 + col] = c * p + f * q + k * r + one * z;
    }
  }
}
