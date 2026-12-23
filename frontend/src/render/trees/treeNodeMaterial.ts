import { NodeMaterial, LightingModel, type Node, type NodeBuilder } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, texture, uv, vec3, vec4, int, sin, pow, fract, dot, cross, mix, clamp, max, abs, select, step, smoothstep,
  normalize, length, positionGeometry, normalLocal, positionPrevious, positionView, positionWorld, positionViewDirection, normalView,
  cameraViewMatrix, screenCoordinate, diffuseColor, dFdx, dFdy, interleavedGradientNoise,
} from 'three/tsl';
import * as THREE from 'three';
import { windAt, windTime } from '../windNode.js';
import { cloudShadeNode } from '../landNodes.js';
import { skyFrameRef, sunDirRef, cloudCoverRef } from '../mood.js';

// The trees under WebGPU: bark and leaves in one draw a kind, a variant and a level (render/TreeField.jsx). Everything a
// tree is comes in three instanced vectors: `treeAt` its foot and size, `treeTurn` its heading and lean, `treeLook` its
// hue, its value, a phase of its own and which share of a cross-fade it draws (render/trees/forest.ts).

type Float = Node<'float'>;
type Vec3 = Node<'vec3'>;
/** What the light falls on: how much of a leaf it is, the sun it lets through, the sky it sees, and the key light's own colour. */
export interface TreeSurface { leaf: Float; through: Float; ao: Float; key: Node<'color'> }

/** Leaves drawn as themselves, their light painted: a soft wrapped key, the sun coming through them, a cool deep crown. */
export class TreeLighting extends LightingModel {
  readonly s: TreeSurface;
  constructor(surface: TreeSurface) {
    super();
    this.s = surface;
  }

  override direct(light: Parameters<LightingModel['direct']>[0]) {
    const { lightDirection, lightColor, reflectedLight } = light as unknown as { lightDirection: Vec3; lightColor: Vec3; reflectedLight: { directDiffuse: Vec3 } };
    const { leaf, through, ao } = this.s;
    const facing = dot(normalView, lightDirection);
    // Bark takes a soft lambert. A crown is thousands of leaves at every angle: its light rolls over the edge.
    const bark = clamp(facing.mul(0.86).add(0.14), 0, 1);
    const crown = smoothstep(-0.42, 0.88, facing).mul(mix(0.5, 1.08, ao));
    // Sun through the leaf: strongest looking into it, and a steady glow on whatever turns its back to it.
    const into = pow(clamp(dot(positionViewDirection.negate(), lightDirection), 0, 1), 3);
    const behind = clamp(facing.mul(-0.6).add(0.4), 0, 1);
    const glow = through.mul(into.mul(0.95).add(0.2)).mul(behind).mul(GLOW);
    const lit = mix(vec3(bark), vec3(crown).add(glow), leaf);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(lit).mul(diffuseColor.rgb).div(Math.PI));
  }

  override indirect(builder: NodeBuilder) {
    const { irradiance, reflectedLight } = builder.context as { irradiance: Vec3; reflectedLight: { indirectDiffuse: Vec3 } };
    const { ao, leaf } = this.s, key = this.s.key as unknown as Vec3;
    // Where the sky is shut out the light that is left has come through leaves: cool and green, never black.
    const shut = mix(vec3(0.34, 0.3, 0.3), vec3(0.42, 0.56, 0.62), leaf);
    const sky = irradiance.mul(mix(shut, vec3(1.12), ao)).mul(mix(1, 1.3, leaf));
    // A sunlit crown is full of light that has already been through a leaf or two: it fills the shade under it.
    const filled = key.mul(mix(vec3(0.075, 0.075, 0.07), vec3(0.23, 0.31, 0.17), leaf)).mul(ao.mul(0.75).add(0.25));
    // A leaf's skin gives back a little of the sky as it is: it keeps deep shade airy and blue.
    const sheen = irradiance.mul(mix(vec3(0.02), vec3(0.036, 0.042, 0.052), leaf)).mul(ao.mul(0.65).add(0.35));
    reflectedLight.indirectDiffuse.addAssign(sky.add(filled).mul(diffuseColor.rgb).add(sheen).div(Math.PI));
  }
}
/** What sunlight becomes through a leaf: its blue gone, its green gold. */
const GLOW = vec3(1.22, 1.45, 0.62);

/** Moss grows on the side the sun never reaches (render/sunArc.js: its noon stands over -x, -z). */
const SHADED = vec3(0.62, 0.35, 0.7);

export class TreeNodeMaterial extends NodeMaterial {
  declare surface: TreeSurface;
  constructor(layers: THREE.Texture) {
    super();
    this.name = 'trees (node)';
    this.lights = true;
    this.fog = true;
    this.side = THREE.DoubleSide;
    this.shadowSide = THREE.DoubleSide;
    this.uniforms = {
      keyDir: uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.fromArray(skyFrameRef.current.keyDir).normalize()),
      keyLight: uniform(new THREE.Color()).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.keyColor).multiplyScalar(skyFrameRef.current.keyIntensity)),
      sunDir: uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.copy(sunDirRef.current)),
      haze: uniform(new THREE.Color()).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.skyHorizon)),
      cover: uniform(1).onFrameUpdate(() => cloudCoverRef.current),
      wine: uniform(new THREE.Color(1, 1, 1)).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.leaf)), // a red moon's night takes the green out
      // render/TreeField.jsx writes these two: the frames drawn, and the cloud shadows' clock, the terrain's own.
      tick: uniform(0),
      time: uniform(0),
    };
    this.compose(layers);
  }

  compose(layers: THREE.Texture) {
    const u = this.uniforms;
    const at = attribute('treeAt', 'vec4'), turn = attribute('treeTurn', 'vec4'), look = attribute('treeLook', 'vec4');
    const tint = attribute('tint', 'vec4'), sway = attribute('sway', 'vec4'), skin = attribute('skin', 'vec4');
    const facing = attribute('facing', 'vec4').xyz.mul(2).sub(1);
    const turned = (v: Vec3) => vec3(v.x.mul(turn.x).add(v.z.mul(turn.y)), v.y, v.z.mul(turn.x).sub(v.x.mul(turn.y)));

    this.positionNode = Fn(() => {
      const p = turned(positionGeometry).mul(at.w).toVar();
      // A tree leans more the higher it goes.
      p.xz.addAssign(turn.zw.mul(p.y));
      const w = (windAt as unknown as (at: Node<'vec2'>) => Vec3)(at.xz).toVar();
      const t = windTime, phase = look.z.mul(6.283), limb = sway.w.mul(6.283).add(phase);
      // The trunk bows downwind and rocks back; each limb swings in its own time; the leaves' lower edges shiver.
      const bow = sway.x.mul(w.z).mul(sin(t.mul(1.15).add(phase)).mul(0.14).add(0.34));
      const swing = sway.y.mul(w.z).mul(0.2);
      const s1 = sin(t.mul(1.9).add(limb)), s2 = sin(t.mul(2.7).add(limb.mul(1.7)));
      const shiver = sway.z.mul(w.z.mul(0.09).add(0.012));
      const f1 = sin(t.mul(7.3).add(limb.mul(5)).add(positionGeometry.x.mul(3))), f2 = sin(t.mul(9.1).add(limb.mul(3)).add(positionGeometry.z.mul(3)));
      p.addAssign(vec3(
        w.x.mul(bow).add(w.x.mul(swing).mul(s1.mul(0.5).add(0.5))).add(f1.mul(shiver)),
        swing.mul(s2).mul(0.55).add(f2.mul(shiver).mul(0.7)),
        w.y.mul(bow).add(w.y.mul(swing).mul(s1.mul(0.5).add(0.5))).add(f2.mul(shiver)),
      ));
      p.addAssign(at.xyz);
      // The slots are re-sorted as the view moves, so last frame's place is this frame's: only the camera moved.
      positionPrevious.assign(p);
      normalLocal.assign(turned(facing));
      return p;
    })();

    const leaf = varying(step(0.5, skin.y), 'vLeaf').setInterpolation('flat');
    const layer = varying(skin.x.mul(255), 'vLayer').setInterpolation('flat');
    const through = varying(skin.z, 'vThrough');
    const paint = varying(tint, 'vPaint');
    const share = varying(look.w, 'vShare').setInterpolation('flat');
    const worldN = varying(turned(facing), 'vWorldN');
    const texel = texture(layers, uv()).depth(int(layer.add(0.5)));
    const eye = length(positionView);

    // A cut-out leaf, seen edge on, is a line: it gives way as it turns, before it can be one. Close to the eye it opens,
    // so a face in the leaves still sees.
    this.maskNode = Fn(() => {
      const side = cross(dFdx(positionView), dFdy(positionView)).toVar();
      const face = abs(dot(side, positionView)).div(max(length(side).mul(eye), 1e-9));
      const thin = smoothstep(0.06, 0.36, face).oneMinus().mul(0.5).add(smoothstep(0.5, 1.5, eye).oneMinus().mul(0.55));
      const kept = texel.a.greaterThan(thin.add(0.5)).or(leaf.lessThan(0.5));
      // Two levels share a crossing tree pixel by pixel: one draws what the other leaves. TAA melts the two.
      const n = fract(interleavedGradientNoise(screenCoordinate.xy).add(u.tick.mul(0.618034)));
      const mine = select(share.greaterThanEqual(0), n.lessThan(share), n.greaterThanEqual(share.negate()));
      return kept.and(mine);
    })();
    this.maskShadowNode = texel.a.greaterThan(0.5).or(leaf.lessThan(0.5));

    const look2 = varying(look, 'vLook').setInterpolation('flat');
    // How far moss has taken the bark: its shaded side, its foot, the backs of its limbs, and where the bark is rough.
    const mossed = Fn(() => {
      const n = normalize(worldN);
      const foot = smoothstep(0, 5, positionWorld.y.sub(varying(at.y, 'vFoot'))).oneMinus();
      const m = dot(n, SHADED).mul(0.55).add(n.y.mul(0.5)).add(foot.mul(0.32)).add(texel.g.mul(0.75)).sub(0.86);
      return smoothstep(0, 0.16, m.add(texel.r.sub(0.5).mul(0.5))).mul(through);
    });

    this.colorNode = Fn(() => {
      const c = paint.rgb.mul(paint.rgb).toVar();
      const v = texel.r.sub(0.5).mul(2);
      const h = texel.g.sub(0.5).mul(2);
      // One leaf from the next: lighter and warmer, darker and cooler.
      const leafy = c.mul(v.mul(0.62).add(1)).mul(vec3(1).add(vec3(0.15, 0.03, -0.14).mul(h)));
      // One tree from the next.
      const own = leafy.mul(vec3(1).add(vec3(0.15, 0.02, -0.16).mul(look2.x))).mul(look2.y).mul(u.wine);
      const wood = c.mul(v.mul(0.95).add(1.04)).mul(vec3(1).add(vec3(0.09, 0, -0.1).mul(h))).mul(mix(1, look2.y, 0.6));
      const green = mix(vec3(0.075, 0.14, 0.032), vec3(0.24, 0.32, 0.07), texel.g).mul(v.mul(0.8).add(1.05));
      return vec4(mix(mix(wood, green, mossed().mul(0.85)), own, leaf), 1);
    })();

    this.normalNode = normalize(cameraViewMatrix.mul(vec4(worldN, 0)).xyz);
    // A leaf asks for the sun's shadow from a step toward the sun: its own crown's front never speckles it, and the masses
    // between it and the sun still shade it.
    this.receivedShadowPositionNode = positionWorld.add(u.keyDir.mul(mix(0.06, 0.75, leaf)));
    const shade = varying(cloudShadeNode(at.xyz, u.sunDir, u.time, u.cover), 'vCloud');
    this.receivedShadowNode = Fn(([shadow]: [Vec3]) => shadow.mul(shade)) as unknown as () => Node; // called with the shadow
    this.surface = { leaf, through: through.mul(texel.b), ao: clamp(paint.a, 0, 1), key: u.keyLight };
  }

  override setupLightingModel() {
    return new TreeLighting(this.surface);
  }
}

/** The shadow the trees cast: drawn only into the sun's maps, from a level of its own (render/TreeField.jsx). In the
 *  view it folds to nothing. */
export class TreeShadowNodeMaterial extends TreeNodeMaterial {
  override compose(layers: THREE.Texture) {
    super.compose(layers);
    this.name = 'tree shadows (node)';
    this.castShadowPositionNode = this.positionNode;
    this.positionNode = Fn(() => { positionPrevious.assign(vec3(0)); return vec3(0); })();
  }
}
