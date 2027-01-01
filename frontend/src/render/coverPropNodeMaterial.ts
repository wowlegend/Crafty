import * as THREE from 'three';
import {
  Fn, If, mx_noise_float, clamp, uniformArray, attribute, vec2, vec3, vec4, float, sin, cos, fract, dot, length, normalize, min, mix, select, max, smoothstep, sqrt, cross, positionGeometry, step, cameraPosition, positionPrevious, normalLocal, varying, texture, int, abs, pow, property, cameraViewMatrix,
} from 'three/tsl';
import { COVER_KINDS } from '../world/coverKinds.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { barkPaint, leafPaint } from './trees/treeNodeMaterial.ts';
import { FIRST_BARK } from './trees/leafLayers.ts';
import { photograph } from './surface.ts';
import { cushions, cutLeaf, tufts, weave, weaves } from './cutLeaf.ts';
import { looksBack, stirredAt, stirredWas, windTime, windTimeWas } from './windNode.ts';
import { coverReader, coverVaryings, CoverNodeMaterial, eye, nightShare, redByNight, wader } from './coverNodes.ts';
import { lampOnGround } from './lampLight.ts';
import { grassByNight, petalsGive } from './petalLight.ts';
import { gone, sight } from './seeThroughNode.ts';
import { lawLook } from './lawLook.ts';
import type { CoverMap } from './coverMap.ts';
import type { FoliageTextures } from './trees/foliage.ts';
import type { NodeBuilder } from 'three/webgpu';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';

// The one material of everything that stands on the land besides grass (render/coverModels.ts): each thing is turned,
// leaned, tinted and swayed in the vertex stage from the twelve floats the terrain worker gave it (world/coverKinds.ts
// PROP_STRIDE), and shrinks away over the last of its kind's reach.

/** `textures` the ground's (render/coverMap.ts), `leaves` the twigs' (render/trees/foliage.ts). */
export function createCoverPropNodeMaterial(textures: CoverMap['textures'], leaves: Pick<FoliageTextures, 'detail'>) {
  const read = coverReader(textures);
  // Every kind is in one draw: how far it is seen, whether it lies on the ground, how much of it there is and whether it is a plant that gives way, by kind.
  const kinds = Array.from({ length: COVER_KINDS.length }, () => new THREE.Vector4(60, 0, 1, 0));
  const kind = uniformArray(kinds, 'vec4').element(int(attribute('aKind', 'float'))) as unknown as Vec4;
  const reach = kind.x, drape = kind.y, share = kind.z;

  const place = Fn((_: unknown, builder: NodeBuilder) => {
    const at = attribute('iAt', 'vec4'), stand = attribute('iStand', 'vec4'), dye = attribute('iDye', 'vec4');
    const paint = attribute('color', 'vec4'), fx = attribute('aFx', 'vec4');
    const seed = stand.w;
    const d = length(at.xz.sub(eye.xz)).add(seed.mul(5)).toVar();
    const grow = float(1).sub(smoothstep(reach.mul(0.84), reach, d)).mul(select(seed.lessThanEqual(share), float(1), float(0)));
    // A flower at the lens is as big as a hero: none stands before one that is behind the player.
    const clear = mix(float(1), smoothstep(0.8, 2.2, length(at.xyz.sub(eye))), sight.w.mul(kind.w));
    const size = at.w.mul(grow).mul(clear).toVar();

    const up = vec3(stand.y, sqrt(max(float(1).sub(dot(stand.yz, stand.yz)), 0.05)), stand.z).toVar();
    const right = normalize(cross(up, vec3(sin(stand.x), 0, cos(stand.x)))).toVar();
    const ahead = cross(right, up).toVar();
    const turn = (v: Vec3) => right.mul(v.x).add(up.mul(v.y)).add(ahead.mul(v.z));
    // The leaves of a bush between a lens that stands off and its hero draw in (sward/leafShaders.ts), and the heart they hid was left as balls in the air: each shrinks with them.
    const round = attribute('aLeaf', 'vec3').x, heart = positionGeometry.add(attribute('normal', 'vec3').mul(round)), inLeaves = fx.z.lessThan(-0.5);
    const drawn = () => {
      const out = at.xyz.add(turn(select(round.lessThan(0), heart, positionGeometry).mul(size))).sub(eye), toward = wader.sub(eye), far = max(length(toward), 0.001), along = dot(out, toward).div(far);
      const between = max(smoothstep(1.7, 2.9, length(out.sub(toward.mul(along.div(far))))).oneMinus().mul(smoothstep(far.sub(1.3), far.sub(0.3), along).oneMinus()), smoothstep(1.4, 3.4, length(out)).oneMinus()).mul(sight.w);
      const keeps = smoothstep(0.05, 0.6, between).oneMinus();
      return select(round.lessThan(0), mix(heart, positionGeometry, keeps), positionGeometry.mul(keeps));
    };
    const local = select(inLeaves, drawn(), positionGeometry).mul(size).toVar();
    const p = at.xyz.add(turn(local)).toVar();
    // The hero walks through it: what stands at their feet leans out of their way, or to their own eyes a seed head is as big as a house. Not under who flies over it.
    const off = at.xz.sub(wader.xz), aside = normalize(off.add(vec2(1e-4, 0))), level = float(1).sub(smoothstep(1.6, 3, at.y.sub(wader.y).abs()));
    const lean = float(1).sub(smoothstep(0.35, 1.3, length(off))).mul(level).mul(1.15).mul(kind.w).toVar();
    const arm = p.sub(at.xyz).toVar(), over = dot(arm.xz, aside), swung = over.mul(cos(lean)).add(arm.y.mul(sin(lean)));
    p.assign(at.xyz.add(vec3(arm.x.add(aside.x.mul(swung.sub(over))), arm.y.mul(cos(lean)).sub(over.mul(sin(lean))), arm.z.add(aside.y.mul(swung.sub(over))))));

    // Leaves and pebbles lie on the ground under each of their corners, not on the one under their middle.
    p.y.assign(mix(p.y, read.height(p.xz).add(local.y).add(size.mul(0.035)), drape));

    const sway = fx.x.mul(size).toVar(), foot = seed.mul(40).add(dot(p.xz, vec2(2.3, 1.9))).toVar();
    const swayed = (wind: Vec3, t: Float) => {
      const hard = min(wind.z, 0.8), quick = sin(t.mul(4.6).add(foot)); // a stem this long, bent further, would lie under the ground
      const aside = wind.xy.mul(hard.mul(0.95)).add(vec2(wind.y.negate(), wind.x).mul(quick.mul(hard).mul(0.16))).mul(sway);
      return vec3(aside.x, sway.mul(hard).mul(hard).mul(-0.18), aside.y);
    };
    // Under the sea no wind blows: the swell carries all that grows there to and fro, slowly, those side by side nearly together.
    const under = at.y.lessThan(SEA_LEVEL - 1);
    const surged = (t: Float) => {
      const beat = t.mul(0.75).add(dot(at.xz, vec2(0.11, 0.07))).add(seed.mul(0.9)), fine = t.mul(1.9).add(foot);
      return vec3(sin(beat).mul(0.34).add(sin(fine).mul(0.05)).add(0.12), sin(beat).abs().mul(-0.05), cos(beat.mul(0.8)).mul(0.16).add(cos(fine).mul(0.05))).mul(sway);
    };
    if (looksBack(builder)) positionPrevious.assign(p.add(select(under, surged(windTimeWas), swayed(stirredWas(at.xz).toVar(), windTimeWas))));
    p.addAssign(select(under, surged(windTime), swayed(stirredAt(at.xz).toVar(), windTime)));

    const { albedo, normal, world, fx: light } = coverVaryings;
    const tip = read.tip(at.xz).rgb, land = read.root(at.xz).rgb.toVar();
    const varied = float(0.9).add(fract(seed.mul(13.7)).mul(0.2));
    const own = paint.rgb.mul(mix(vec3(1), dye.rgb, paint.w)).mul(varied).toVar();
    // In the great wind (world/law.ts) what is green on the land has turned too: a bush here is red, there amber.
    const green = smoothstep(0.08, 0.35, own.y.sub(max(own.x, own.z)).div(max(own.y, 0.001))).mul(lawLook.gold).mul(select(under, 0, 1));
    own.assign(mix(own, mix(vec3(1.5, 0.42, 0.1), vec3(1.6, 0.86, 0.16), fract(seed.mul(7.3))).mul(dot(own, vec3(0.3, 0.6, 0.1))).mul(1.5), green));
    // Moss, snow or blown sand on what faces up, and the foot of a stone or a log sunk in the land's own colour.
    const lies = fx.w.mul(dye.w);
    const sunk = float(1).sub(smoothstep(-0.02, 0.2, local.y)).mul(dye.w).mul(0.55);
    albedo.assign(mix(own, mix(land, tip, 0.25), max(select(fx.y.lessThan(0), 0, lies), sunk))); // on a stone it is grown point by point, below
    normal.assign(turn(attribute('normal', 'vec3')));
    normalLocal.assign(normal);
    world.assign(p);
    const sap = max(fx.y, 0);
    albedo.mulAssign(redByNight(albedo).mul(mix(float(1), grassByNight, smoothstep(0.05, 0.2, fx.y))));
    // A flower's petals shine by night as the rivers of them do (petalLight.ts): of all that stands here they alone let light through and are bluer than green.
    const petals = smoothstep(0.02, 0.2, max(own.r, own.b).sub(own.g)).mul(smoothstep(0, 0.04, own.b.sub(own.g))).mul(smoothstep(0.05, 0.2, sap));
    light.assign(vec4(sap, select(fx.y.lessThan(0), dye.w.negate(), sap.mul(0.35)), 1, max(fx.z, 0).mul(nightShare).mul(select(under, mix(float(3.6), 0.4, step(SEA_LEVEL, cameraPosition.y)), float(1.3))).add(petals.mul(petalsGive(at.xz)).mul(0.8))));
    return p;
  });

  // Stone is worked over with a dry brush: broad stains, streaks that run down it, and pale lichen in blots.
  const leaf = varying(attribute('aLeaf', 'vec3'), 'vCoverLeaf');
  const worn = leaf.z.greaterThan(-0.5);
  const texel = texture(leaves.detail, leaf.xy).depth(int(max(leaf.z, 0).add(0.5)));
  // and it is a photographed rock, laid on from three sides (surface.ts), its hollows in its own relief.
  const { world, fx, normal } = coverVaryings;
  const cut = cutLeaf(leaf), barked = leaf.z.greaterThan(FIRST_BARK - 0.5);
  const up = normalize(normal), stony = fx.y.lessThan(-0.01), sharp = pow(abs(up), vec3(5)), facing = sharp.div(dot(sharp, vec3(1)));
  const sides = [world.zy, world.xz.add(0.37), world.xy.add(0.71)].map((q) => q.div(1.7));
  const [photo, relief] = [photograph('rock.color', true), photograph('rock.normal', false)].map((t) => { return sides.map((q) => texture(t, q).rgb); });
  // At arm's length a photograph of two metres is a blur: within some paces the same rock lies over it once more, five times as fine.
  const [grit, chips] = [photograph('rock.color', true), photograph('rock.normal', false)].map((t) => { return sides.map((q) => texture(t, q.mul(4.7).add(0.23)).rgb); });
  const away = length(world.sub(eye)), close = float(1).sub(smoothstep(2.5, 9, away));
  // A coral is a skin of small mouths over folds; what is thin enough for the sun to shine through is weed, and what wears a leaf's picture a leaf.
  const coral = worn.not().and(world.y.lessThan(SEA_LEVEL - 1)).and(fx.x.lessThan(0.6)).and(stony.not());
  /** Which way it faces there, and how thick it is overgrown: above nought there is moss on it, or snow, or blown sand. Read for a stone or a coral alone: a flower or a bush pays nothing for it. */
  const facet = Fn(() => {
    const n = up.toVar(), grown = float(-1).toVar();
    If(stony, () => {
      // The faces that broke it are not planes: they swell and sink by a hand's breadth, and the photograph's beds stand out of them.
      const slope = relief.map((t, i) => t.xy.mul(2).sub(1).mul(2.4).add(chips[i].xy.mul(2).sub(1).mul(close.mul(1.5))));
      const swell = weaves(world.mul(3.4) as Vec3).mul(0.3).add(weaves(world.mul(9.7) as Vec3).mul(0.15));
      const s = normalize(vec3(up.x, slope[0].y.add(up.y), slope[0].x.add(up.z)).mul(facing.x).add(vec3(slope[1].x.add(up.x), up.y, slope[1].y.add(up.z)).mul(facing.y)).add(vec3(slope[2].x.add(up.x), slope[2].y.add(up.y), up.z).mul(facing.z)).add(swell)).toVar();
      // It grows thick on what faces up, in the hollows first, and it has an edge. It was a tint that ran out over a metre, and close by the stone looked like glass.
      grown.assign(mix(up.y, s.y, 0.45).add(weave(world.mul(2.3).add(5) as Vec3).mul(0.17)).sub(mix(float(1.3), 0.52, fx.y.negate())));
      const soft = vec3(0).toVar(), e = 0.004;
      If(close.greaterThan(0.02).and(grown.greaterThan(0)), () => { soft.assign(vec3(tufts(world.add(vec3(e, 0, 0))), tufts(world.add(vec3(0, e, 0))), tufts(world.add(vec3(0, 0, e)))).sub(tufts(world)).mul(close).mul(0.6)); });
      If(grown.greaterThan(0), () => { soft.addAssign(cushions(world.mul(17) as Vec3).xyz.mul(smoothstep(34, 18, away)).mul(0.45)); });
      n.assign(normalize(mix(s, up.mul(1.6).add(s.mul(0.3)).sub(soft), smoothstep(0, 0.08, grown))));
    }).ElseIf(coral, () => {
      const bump = chips.map((t) => t.xy.mul(2).sub(1).mul(close.mul(1.5)));
      n.assign(normalize(up.add(vec3(0, bump[0].y, bump[0].x).mul(facing.x)).add(vec3(bump[1].x, 0, bump[1].y).mul(facing.y)).add(vec3(bump[2].x, bump[2].y, 0).mul(facing.z))));
    });
    return vec4(n, grown);
  });
  const shaped = facet().toVar() as unknown as Vec4;
  /** How a coral's own light lies on it, point by point, of what its vertices give; 1 on all else. */
  const coralGives = property('vec3', 'CoralGives');
  const paint = Fn(([albedo]: [Vec3]) => {
    coralGives.assign(1);
    gone({ stands: true, short: 0, size: 0.45, cuts: true }).discard(); // a boulder between the lens and the hero opens, one they lie against too; one beside them stays stone
    const rib = select(leaf.z.lessThan(-4.5), vec3(0.66, 0.56, 0.36), albedo.mul(1.25).add(vec3(0.05, 0.07, 0.02))), dry = mix(vec3(1), vec3(0.95, 0.5, 0.28), max(cut.z.negate(), 0));
    const c = select(barked, barkPaint(albedo.mul(1.5), texel), select(worn, leafPaint(albedo, texel), mix(albedo.mul(cut.y), rib, max(cut.z, 0)).mul(dry))).toVar();
    // A bush's heart, where its leaves leave it open, is more leaves in its own shade: one plain colour was a green ball in the grass.
    If(leaf.x.lessThan(-0.01), () => { c.mulAssign(smoothstep(-1, 1.1, weave(world.mul(17).add(2)).add(weave(world.mul(43)).mul(0.7))).mul(0.95).add(0.12)); });
    If(stony, () => {
      const broad = mx_noise_float(world.mul(2.1));
      const streak = mx_noise_float(world.mul(vec3(9, 2.6, 9)));
      // The photograph is of a brown rock: whole, its colour and the land's own sandstone made amber of each other.
      const paled = (t: Vec3) => mix(vec3(dot(t, vec3(0.3, 0.59, 0.11))), t, 0.35).mul(2);
      const grain = paled(photo[0].mul(facing.x).add(photo[1].mul(facing.y)).add(photo[2].mul(facing.z)) as Vec3).toVar();
      const speck = paled(grit[0].mul(facing.x).add(grit[1].mul(facing.y)).add(grit[2].mul(facing.z)) as Vec3).toVar();
      c.mulAssign(mix(vec3(1), grain, 0.9).mul(mix(vec3(1), speck, close.mul(0.75))));
      const blot = smoothstep(0.22, 0.34, mx_noise_float(world.mul(5.3).add(11)).add(broad.mul(0.35)));
      c.mulAssign(broad.mul(0.2).add(streak.mul(0.24)).add(1));
      c.assign(mix(c, c.mul(vec3(1.22, 1.24, 1.02)).add(0.02), blot.mul(0.6)));
      // Under each bed it is dark and over it light, in the shade too, where no lamp shows its relief; and a few cracks run through it.
      const bare = shaped.y.sub(up.y), crack = smoothstep(0.004, 0.03, abs(mx_noise_float(world.mul(1.35).add(bare.mul(0.07)).add(3))).add(away.mul(-0.0006)));
      c.mulAssign(clamp(bare.mul(0.95).add(1), 0.42, 1.5).mul(crack.mul(0.6).add(0.4)));
      const lies = smoothstep(0, 0.07, shaped.w), here = mix(read.root(world.xz).rgb, read.tip(world.xz).rgb, 0.45).toVar(), rim = pow(float(1).sub(abs(dot(up, normalize(eye.sub(world))))), 3);
      // Only what is green has tufts: snow and sand lie smooth. It is thick enough to throw a little shade on the stone at its edge.
      const grows = smoothstep(0.02, 0.12, here.g.sub(max(here.r, here.b))), clump = weave(world.mul(7.1).add(9)).toVar();
      const lump = smoothstep(-1.05, 0.5, weave(world.mul(17) as Vec3)).sub(0.62).mul(smoothstep(34, 18, away)).mul(0.62);
      // From some steps off it is cushions, dark between them, and here and there gone old and golden: in one tone it was a cap of felt.
      const lush = here.mul(mix(float(1), tufts(world).mul(close).mul(0.34).add(0.72).add(smoothstep(0, 0.3, shaped.w).mul(0.16)).add(lump).add(clump.mul(0.14)).add(broad.mul(0.16)).add(rim.mul(0.45)), grows)).mul(mix(vec3(1), vec3(1.42, 1.06, 0.62), smoothstep(-0.02, 0.4, broad.add(clump.mul(0.3))).mul(0.5).mul(grows)));
      c.assign(mix(c.mul(smoothstep(-0.13, 0, shaped.w).mul(0.42).oneMinus()), lush.mul(redByNight(lush)), lies));
    }).ElseIf(coral, () => {
      const speck = grit[0].mul(facing.x).add(grit[1].mul(facing.y)).add(grit[2].mul(facing.z)), pores = speck.r.add(speck.g).add(speck.b).mul(0.95);
      // Folds a hand wide, by reach of arm fine ones on them, and mouths no wider than a finger's tip: each is worked out no farther off than it can be seen.
      const folds = weave(world.mul(27).add(3)).mul(0.9).toVar(), mouths = float(1).toVar();
      If(away.lessThan(11), () => {
        folds.assign(mix(folds, weave(world.mul(62)).add(folds.mul(0.67)), smoothstep(11, 7, away)));
        If(close.greaterThan(0.02), () => { mouths.assign(mix(float(1), smoothstep(-0.2, 0.9, weave(world.mul(210))).mul(0.6).add(0.75), close)); });
      });
      c.mulAssign(smoothstep(-1.1, 1.3, folds).mul(0.62).add(0.58).mul(mouths).mul(mix(float(1), pores, close.mul(0.6))));
      c.assign(mix(c, c.yzx.mul(0.35).add(c.mul(0.65)), sin(world.x.mul(6.1).add(sin(world.z.mul(5.3).add(world.y.mul(3.7))).mul(1.6))).mul(0.3).add(0.3)));
      // By night its light comes out of the folds and is strongest at its edge: laid on evenly it made painted plastic of it.
      const edge = float(1).sub(abs(dot(up, normalize(eye.sub(world)))));
      coralGives.assign(pow(smoothstep(-1.2, 1.2, folds), 1.7).mul(1.1).add(0.2).mul(mouths).mul(edge.mul(edge).mul(1.3).add(0.5)).mul(c.div(max(c.x, max(c.y, c.z)).add(0.02)).add(0.12)));
    });
    return c;
  });

  const material = new CoverNodeMaterial('cover props', place, paint, true);
  material.emissiveNode = coverVaryings.albedo.mul(lampOnGround(world).mul(fx.z).mul(1.8).add(vec3(fx.w).mul(coralGives)));
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(shaped.xyz, 0)).xyz);
  material.maskNode = select(worn, texel.a.greaterThan(0.5).or(barked), cut.x.greaterThan(0));
  Object.assign(material.userData, { eye, kinds, leafy: true });
  return material;
}
