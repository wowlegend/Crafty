import { NodeMaterial, LightingModel, type Node, type NodeBuilder } from 'three/webgpu';
import {
  Fn, attribute, varying, uniform, texture, uv, vec3, vec4, int, sin, pow, fract, dot, cross, mix, clamp, max, abs, select, step, smoothstep,
  normalize, length, sqrt, positionGeometry, normalLocal, positionPrevious, positionView, positionWorld, positionViewDirection, normalView,
  cameraViewMatrix, modelWorldMatrix, screenCoordinate, diffuseColor, dFdx, dFdy, interleavedGradientNoise, If, min,
} from 'three/tsl';
import * as THREE from 'three';
import type { FoliageTextures } from './foliage.ts';
import { capCoat, inBlossom, sunkOwn } from '../lawLook.ts';
import type { Float, Tint, Vec2, Vec3 } from '../../types/nodes.ts';
import { carriedBy } from './carriedTrees.ts';
import { gone, sight } from '../seeThroughNode.ts';
import { looksBack, windAt, windTime, windTimeWas, windWas } from '../windNode.ts';
import { cloudShadeNode } from '../landNodes.js';
import { skyFrameRef, sunDirRef } from '../mood.js';
import { treeGives } from '../livingLight.ts';
import { redByNight } from '../coverNodes.ts';

// The trees: bark and leaves in one draw a kind, a variant and a level (render/TreeField.jsx). Everything a
// tree is comes in three instanced vectors: `treeAt` its foot and size, `treeTurn` its heading and lean, `treeLook` its
// hue, its value, a phase of its own and which share of a cross-fade it draws (render/trees/forest.ts).

/** What the light falls on: how much of a leaf it is, the sun it lets through, the sky it sees, and the key light's own colour. */
export interface TreeSurface { leaf: Float; through: Float; ao: Float; key: Vec3 }

/** A layer's texel (leafLayers.js) as light over the tree's own colour. */
const lightOf = (texel: Node<'vec4'>) => texel.r.mul(texel.r).mul(4);
/** One leaf from the next: lighter and warmer, darker and cooler; and the brown of the twig that carries it. */
export const leafPaint = (own: Vec3, texel: Node<'vec4'>) => mix(vec3(0.115, 0.075, 0.048), own.mul(vec3(1).add(vec3(0.34, 0.06, -0.3).mul(texel.g.sub(0.5).mul(2)))), texel.b)
  .mul(lightOf(texel).pow(1.35).mul(0.9).add(0.1));
export const barkPaint = (own: Vec3, texel: Node<'vec4'>) => own.mul(lightOf(texel).mul(0.9).add(0.1));

/** The slope of a picture laid by `at` over a surface that faces `n` in view space, turned into a facing of its own.
 *  Its derivatives are taken here: call it at the top of a stage. */
const sloped = (n: Vec3, slope: Node<'vec2'>, at: Node<'vec2'>) => {
  const p0 = dFdx(positionView).toVar(), p1 = dFdy(positionView).toVar(), t0 = dFdx(at).toVar(), t1 = dFdy(at).toVar();
  const a = cross(p1, n).toVar(), b = cross(n, p0).toVar();
  const T = a.mul(t0.x).add(b.mul(t1.x)).toVar(), B = a.mul(t0.y).add(b.mul(t1.y)).toVar();
  const k = max(max(dot(T, T), dot(B, B)), 1e-12).inverseSqrt();
  return normalize(T.mul(slope.x.mul(k)).add(B.mul(slope.y.mul(k))).add(n.mul(sqrt(max(dot(slope, slope).oneMinus(), 0.04)))));
};

/** Leaves drawn as themselves: a soft wrapped key, the sun coming through them, a waxy glint, a cool deep crown. */
export class TreeLighting extends LightingModel {
  readonly s: TreeSurface;
  constructor(surface: TreeSurface) {
    super();
    this.s = surface;
  }

  override direct(light: Parameters<LightingModel['direct']>[0]) {
    const { lightDirection, lightColor, reflectedLight } = light as unknown as { lightDirection: Vec3; lightColor: Vec3; reflectedLight: { directDiffuse: Vec3; directSpecular: Vec3 } };
    const { leaf, through, ao } = this.s;
    const facing = dot(normalView, lightDirection);
    // Bark takes a soft lambert. A crown is thousands of leaves at every angle: its light rolls over the edge.
    const bark = clamp(facing.mul(0.86).add(0.14), 0, 1);
    const crown = smoothstep(-0.36, 0.98, facing).mul(mix(0.3, 1.1, ao));
    // Sun through the leaf: strongest looking into it, and a steady glow on whatever turns its back to it.
    const into = pow(clamp(dot(positionViewDirection.negate(), lightDirection), 0, 1), 3);
    const behind = clamp(facing.mul(-0.6).add(0.4), 0, 1);
    const glow = through.mul(into.mul(0.95).add(0.36)).mul(behind).mul(GLOW);
    const lit = mix(vec3(bark), vec3(crown).add(glow), leaf);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(lit).mul(diffuseColor.rgb).div(Math.PI));
    const half = normalize(lightDirection.add(positionViewDirection));
    reflectedLight.directSpecular.addAssign(lightColor.mul(pow(clamp(dot(normalView, half), 0, 1), 16)).mul(mix(0.012, 0.045, leaf)).mul(ao));
  }

  override indirect(builder: NodeBuilder) {
    const { irradiance, reflectedLight } = builder.context as { irradiance: Vec3; reflectedLight: { indirectDiffuse: Vec3 } };
    const { ao, leaf, key } = this.s;
    // Where the sky is shut out the light that is left has come through leaves: cool and green, never black.
    const shut = mix(vec3(0.34, 0.3, 0.3), vec3(0.5, 0.64, 0.6), leaf);
    const sky = irradiance.mul(mix(shut, vec3(1.12), ao)).mul(mix(1, 1.15, leaf));
    // A sunlit crown is full of light that has already been through a leaf or two: it fills the shade under it.
    const filled = key.mul(mix(vec3(0.075, 0.075, 0.07), vec3(0.13, 0.17, 0.08), leaf)).mul(ao.mul(0.7).add(0.3));
    // A leaf's skin gives back a little of the sky as it is: it keeps deep shade airy and blue.
    const sheen = irradiance.mul(mix(vec3(0.02), vec3(0.036, 0.042, 0.052), leaf)).mul(ao.mul(0.65).add(0.35));
    reflectedLight.indirectDiffuse.addAssign(sky.add(filled).mul(diffuseColor.rgb).add(sheen).div(Math.PI));
  }
}
/** What sunlight becomes through a leaf: its blue gone, its green gold. */
const GLOW = vec3(1.22, 1.45, 0.62);

/** The light a great mushroom gives by night: what is pale of it, its gills, its threads, its warts and the veins in its stem, shines like the sea, or violet
 *  where it is lilac; its skin, thin at the rim, shows its own colour lit from behind. `own` its paint, linear. */
export const capLight = (own: Node<'vec3'>, sunDir: Node<'vec3'>) => {
  const pale = smoothstep(0.3, 0.45, min(own.r, min(own.g, own.b)).div(max(own.r, max(own.g, own.b)))), hue = mix(vec3(0.02, 0.92, 1.12), vec3(0.72, 0.3, 1.5), smoothstep(0.02, 0.1, min(own.b.sub(own.r), own.r.sub(own.g)).div(max(own.r, own.b))));
  return mix(own.mul(own).mul(1.6), hue, pale).mul(smoothstep(0.08, -0.16, sunDir.y));
};

/** How much of the sun comes through a cap. */
const BELLY = 0.42;

/** Moss, linear: in its hollows and on its cushions. */
const MOSS_DEEP = vec3(0.05, 0.1, 0.018), MOSS_TIP = vec3(0.2, 0.3, 0.045);
/** Moss grows on the side the sun never reaches (render/sunArc.js: its noon stands over -x, -z). */
const SHADED = vec3(0.62, 0.35, 0.7);

/** `layers`: { detail, relief }, treeGeometry.js leafTexture's. */
export class TreeNodeMaterial extends NodeMaterial {
  declare surface: TreeSurface;
  declare emissiveNode: Node | null; // three's own (NodeMaterial.setupLighting), missing from its types
  uniforms = {
    keyDir: uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.fromArray(skyFrameRef.current.keyDir).normalize()),
    keyLight: uniform(new THREE.Color()).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.keyColor).multiplyScalar(skyFrameRef.current.keyIntensity)) as unknown as Tint,
    sunDir: uniform(new THREE.Vector3(0, 1, 0)).onFrameUpdate((_, u) => u.value.copy(sunDirRef.current)),
    haze: uniform(new THREE.Color()).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.skyHorizon)) as unknown as Tint,
    wine: uniform(new THREE.Color(1, 1, 1)).onFrameUpdate((_, u) => u.value.copy(skyFrameRef.current.leaf)) as unknown as Tint, // a red moon's night takes the green out
    tick: uniform(0), // the frames drawn (render/TreeField.tsx)
  };

  constructor(layers: FoliageTextures) {
    super();
    this.name = 'trees';
    this.userData.leafy = true; // render/sunShadowFilter.ts
    this.userData.openSky = true; // render/skyLightNode.ts
    this.lights = true;
    this.fog = true;
    this.side = THREE.DoubleSide;
    this.shadowSide = THREE.DoubleSide;
    this.compose(layers);
  }

  compose(layers: FoliageTextures) {
    const u = this.uniforms;
    const at = attribute('treeAt', 'vec4'), turn = attribute('treeTurn', 'vec4'), look = attribute('treeLook', 'vec4');
    const tint = attribute('tint', 'vec4'), sway = attribute('sway', 'vec4'), skin = attribute('skin', 'vec4');
    const facing = attribute('facing', 'vec4').xyz.mul(2).sub(1);
    const turned = (v: Vec3) => vec3(v.x.mul(turn.x).add(v.z.mul(turn.y)), v.y, v.z.mul(turn.x).sub(v.x.mul(turn.y)));

    this.positionNode = Fn((_: unknown, builder: NodeBuilder) => {
      const p = turned(positionGeometry).mul(at.w).toVar();
      // A tree leans more the higher it goes.
      p.xz.addAssign(turn.zw.mul(p.y));
      const phase = look.z.mul(6.283).toVar(), limb = sway.w.mul(6.283).add(phase).toVar(), rest = p.add(at.xyz).toVar();
      // The trunk bows downwind and rocks back; each limb swings in its own time; the leaves' lower edges shiver.
      const swayed = (w: Vec3, t: Float) => {
        const bow = sway.x.mul(w.z).mul(sin(t.mul(1.15).add(phase)).mul(0.14).add(0.34));
        const swing = sway.y.mul(w.z).mul(0.2);
        const s1 = sin(t.mul(1.9).add(limb)), s2 = sin(t.mul(2.7).add(limb.mul(1.7)));
        const shiver = sway.z.mul(w.z.mul(0.09).add(0.012));
        const f1 = sin(t.mul(7.3).add(limb.mul(5)).add(positionGeometry.x.mul(3))), f2 = sin(t.mul(9.1).add(limb.mul(3)).add(positionGeometry.z.mul(3)));
        return vec3(
          w.x.mul(bow).add(w.x.mul(swing).mul(s1.mul(0.5).add(0.5))).add(f1.mul(shiver)),
          swing.mul(s2).mul(0.55).add(f2.mul(shiver).mul(0.7)),
          w.y.mul(bow).add(w.y.mul(swing).mul(s1.mul(0.5).add(0.5))).add(f2.mul(shiver)),
        );
      };
      // The slots are re-sorted as the view moves, so last frame's place is worked out here, from the wind of then.
      if (looksBack(builder)) positionPrevious.assign(rest.add(swayed(windWas(at.xz).toVar(), windTimeWas)).sub(carriedBy(look.z)));
      p.assign(rest.add(swayed(windAt(at.xz).toVar(), windTime)));
      normalLocal.assign(turned(facing));
      return p;
    })();

    const leaf = varying(step(0.5, skin.y), 'vLeaf').setInterpolation('flat');
    const layer = varying(skin.x.mul(255), 'vLayer').setInterpolation('flat');
    const given = varying(vec3(skin.zw, smoothstep(0.02, 0.1, sway.y)), 'vThrough'), through = given.x, limbs = given.z; // and whether it is a limb that swings, not the trunk
    const paint = varying(tint, 'vPaint');
    const share = varying(look.w, 'vShare').setInterpolation('flat');
    // The field's own meshes stand unturned; a tree on its way down is a mesh of its own, turned about its cut (felling.ts).
    const worldN = varying(modelWorldMatrix.mul(vec4(turned(facing), 0)).xyz, 'vWorldN');
    const texel = texture(layers.detail, uv()).depth(int(layer.add(0.5)));
    const eye = length(positionView);

    // A cut-out leaf, seen edge on, is a line: it gives way as it turns, before it can be one. Close to the eye it opens,
    // so a face in the leaves still sees.
    this.maskNode = Fn(() => {
      const side = cross(dFdx(positionView), dFdy(positionView)).toVar();
      const face = abs(dot(side, positionView)).div(max(length(side).mul(eye), 1e-9));
      // And the leaves between a lens that stands off and its hero wither from their rims, all the way there and well round them.
      const far = max(length(sight.xyz), 0.001), along = dot(positionView, sight.xyz).div(far), off = length(positionView.sub(sight.xyz.mul(along.div(far))));
      const between = max(smoothstep(1.7, 2.9, off).oneMinus().mul(smoothstep(far.sub(1.3), far.sub(0.3), along).oneMinus()), smoothstep(1.4, 3.4, eye).oneMinus()).mul(sight.w);
      const thin = smoothstep(0.06, 0.36, face).oneMinus().mul(0.5).add(max(smoothstep(0.5, 1.5, eye).oneMinus(), between).mul(0.55));
      const n = fract(interleavedGradientNoise(screenCoordinate.xy).add(u.tick.mul(0.618034)));
      // A trunk opens round the hero as a wall does: the lens goes through it (player/probe.ts lensStops).
      // Its limbs go where their leaves have gone: left there, they were bare rods across the picture. They melt away: cut clean, the snow a bough carries
      // stood before the lens as a sawn shell.
      const kept = select(leaf.lessThan(0.5), gone({ cuts: true }).not().and(limbs.mul(max(between, smoothstep(0.9, 1.9, eye).oneMinus())).lessThan(n.mul(0.5).add(0.06))), texel.a.greaterThan(thin.add(0.5)));
      // Two levels share a crossing tree pixel by pixel: one draws what the other leaves. TAA melts the two.
      const mine = select(share.greaterThanEqual(0), n.lessThan(share), n.greaterThanEqual(share.negate()));
      return kept.and(mine);
    })();
    this.maskShadowNode = texel.a.greaterThan(0.5).or(leaf.lessThan(0.5));

    const look2 = varying(look, 'vLook').setInterpolation('flat');
    // How far moss has taken the bark: its shaded side, its foot, the backs of its limbs, and where the bark is rough.
    const mossed = Fn(() => {
      const n = normalize(worldN);
      const foot = smoothstep(0, 5, positionWorld.y.sub(varying(at.y, 'vFoot'))).oneMinus();
      const p = positionWorld, patch = sin(p.y.mul(1.7).add(sin(p.x.mul(2.9).add(p.z.mul(2.3))).mul(1.6))).mul(sin(p.x.mul(3.7).sub(p.z.mul(4.1)).add(p.y.mul(0.8)))).mul(0.17);
      const m = dot(n, SHADED).mul(0.55).add(n.y.mul(0.5)).add(foot.mul(0.38)).add(patch).add(texel.b.mul(0.4)).sub(0.62);
      return smoothstep(0, 0.3, m).mul(through);
    });

    this.colorNode = Fn(() => {
      const c = capCoat(paint.rgb.mul(paint.rgb) as unknown as Vec3, look2.x as unknown as Float).toVar();
      // One tree from the next.
      const own = leafPaint(inBlossom(c.mul(vec3(1).add(vec3(0.2, 0.02, -0.2).mul(look2.x))), sunkOwn(look2.x, look2.y)), texel).mul(look2.y).mul(u.wine).mul(redByNight(c));
      const wood = barkPaint(c, texel).mul(mix(1, look2.y, 0.6));
      const green = mix(MOSS_DEEP, MOSS_TIP, texel.b).mul(lightOf(texel).mul(0.7).add(0.4));
      return vec4(mix(mix(wood, green, mossed().mul(0.88)), own, leaf), 1);
    })();

    // A great mushroom gives its own light by night (growTree.ts `mushroom`), and slowly, each in its own time, a brighter one climbs its stem and runs out
    // along its gills. Nothing else in a wood pays for it.
    this.emissiveNode = Fn(() => {
      const light = vec3(0).toVar();
      If(given.y.greaterThan(0.01), () => {
        const own = paint.rgb.mul(paint.rgb), wave = sin(windTime.mul(1.05).sub(uv().y.mul(2.4)).add(look2.z.mul(6.283))).mul(0.5).add(0.5);
        light.assign(capLight(own, u.sunDir as unknown as Node<'vec3'>).mul(given.y.mul(given.y)).mul(wave.mul(wave).mul(wave).mul(1.2).add(0.95)));
        // By day the sun comes down through its flesh: from under it the gills are a lit lamp's shade and not a cellar's roof.
        light.addAssign(own.mul(vec3(1.24, 1, 0.8)).mul(u.keyLight).mul(smoothstep(0, 0.35, u.sunDir.y)).mul(smoothstep(-0.05, -0.4, normalize(worldN).y)).mul(given.y).mul(BELLY));
      });
      light.addAssign(treeGives(at.xz as unknown as Vec2).mul(leaf).mul(lightOf(texel)).mul(clamp(paint.a, 0, 1)).mul(0.7)); // in the night without end every crown shines
      return light;
    })();

    const slopes = texture(layers.relief, uv()).depth(int(layer.add(0.5))).xy.mul(2).sub(1);
    this.normalNode = Fn(() => {
      const crown = normalize(cameraViewMatrix.mul(vec4(worldN, 0)).xyz).toVar();
      const flat = normalize(cross(dFdx(positionView), dFdy(positionView))).toVar();
      flat.assign(select(dot(flat, positionView).greaterThan(0), flat.negate(), flat));
      const own = sloped(mix(crown, flat, leaf), slopes, uv()).toVar();
      // Near, each leaf has a facing of its own; afar they are one soft mass.
      return normalize(mix(own, mix(crown, own, mix(0.75, 0.3, smoothstep(8, 55, eye))), leaf));
    })();
    // A leaf asks for the sun's shadow from a step toward the sun: its own crown's front never speckles it, and the masses
    // between it and the sun still shade it.
    this.receivedShadowPositionNode = positionWorld.add(u.keyDir.mul(mix(0.06, 0.75, leaf)));
    const shade = varying(cloudShadeNode(at.xyz, u.sunDir), 'vCloud');
    this.receivedShadowNode = Fn(([shadow]: [Vec3]) => shadow.mul(shade)) as unknown as () => Node; // called with the shadow
    this.surface = { leaf, through: through.mul(texel.b).mul(leaf), ao: clamp(paint.a, 0, 1), key: u.keyLight };
  }

  override setupLightingModel() {
    return new TreeLighting(this.surface);
  }

  override setupOutput(builder: NodeBuilder, outputNode: Node) {
    const out = super.setupOutput(builder, outputNode) as Node<'vec4'>;
    // An opaque surface's alpha says how much of the screen's occlusion it takes (render/coverNodes.js): to that pass a crown
    // is a cloud of splinters and goes black in dots. Its own hollows are grown into it. Bark takes
    // less than its share too, or the leaves before it dot it black.
    return vec4(out.rgb, mix(0.4, 0.1, this.surface.leaf));
  }
}

/** The shadow the trees cast: drawn only into the sun's maps, from a level of its own (render/TreeField.jsx). In the
 *  view it folds to nothing. */
export class TreeShadowNodeMaterial extends TreeNodeMaterial {
  override compose(layers: FoliageTextures) {
    super.compose(layers);
    this.name = 'tree shadows';
    this.castShadowPositionNode = this.positionNode;
    this.positionNode = Fn(() => { positionPrevious.assign(vec3(0)); return vec3(0); })();
  }
}
