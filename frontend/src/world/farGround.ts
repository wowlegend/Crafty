import {
  Fn, If, property, uniform, texture, varying, positionWorld, vec4, dFdx, dFdy, vec2, vec3, float, int, abs, dot, exp, max, mix, normalize, smoothstep, sin, cos,
} from 'three/tsl';
import { TOPS, cloths } from './farLandMaps.js';
import { ROOF_SPAN } from './farTextures.js';
import { cliffMacro, laid, rockColour } from './groundLook.ts';
import { bedAt, mesaBy, painted } from './paintedHills.ts';
import { farSward, flowering } from './farSward.ts';
import { bedShade } from './bedsNode.ts';
import { EASY as EASY_LEAN, STEEP as STEEP_LEAN } from './relief.ts';
import { FAR_SEA_Y } from './farLevels.js';
import { hexLinear, FAR_BIOME } from './farPalette.js';
import * as THREE from 'three';
import type { Node, UniformNode } from 'three/webgpu';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import type { Rgb } from './biomeTable.ts';
import type { TreeKind } from './treeKinds.ts';
import { woodInBlossom } from '../render/lawLook.ts';
import { skyFrameRef } from '../render/mood.js';
import { waterKind } from '../render/waterNodes.ts';
import { climateNoise, lawHere } from './climate.ts';
import { isCarved } from './worldNoise.ts';
import { breathes, landHue, livingAt } from '../render/livingLight.ts';

// The far land's paint: a point's biome colour, slope and height in, a painted surface out. Biomes lie in broad brush
// patches; steep ground is rock, laid in ledges and combed by water; loose stone gathers under it; snow keeps to what
// is flat enough to hold it, with a crisp edge; sand runs along the water.

const c3 = (hex: string) => vec3(...hexLinear(hex));
/** A crown's mean colour over a green meadow, among pines and under snow: the trees' own, once their pictures are taken. */
const tone = (hex: string) => uniform(new THREE.Color().setRGB(...hexLinear(hex))) as unknown as UniformNode<'vec3', THREE.Color>; // three's types multiply a colour by nothing but a float
const crowns = { oak: tone('#6F9A38'), pine: tone('#4F7F4A'), snowpine: tone('#93AEB4') } as const satisfies Partial<Record<TreeKind, unknown>>;
export function setCrownTones(tones: Readonly<Partial<Record<TreeKind, Rgb>>>) {
  for (const [kind, u] of Object.entries(crowns)) { const rgb = tones[kind as keyof typeof crowns]; if (rgb) u.value.setRGB(...rgb); }
}
/** A red moon's night takes the green out of every leaf, near (render/trees/treeNodeMaterial.ts) and far. */
export const wine = uniform(new THREE.Color(1, 1, 1)).onRenderUpdate((_, self) => self.value.copy(skyFrameRef.current.leaf)) as unknown as Node<'vec3'>;
/** 1 in a world whose swamps come down to the water with no beach, and 0 in one that keeps its old land (columnSurface.ts). */
export const bogShore = uniform(1).onFrameUpdate(() => (isCarved(climateNoise()) ? 1 : 0)) as unknown as UniformNode<'float', number>;
/** 0 under a winter that never ends, when snow lies down to the ice (law.ts). */
const goldShore = uniform(1).onFrameUpdate(() => (lawHere() === 'winter' ? 0 : 1)) as unknown as UniformNode<'float', number>;
/** Metres a tile of gullies spans across a flank. */
const CRAG_SPAN = 290;
const FOREST_GROUND = c3(FAR_BIOME.forest.ground);
const farLean = property('vec2', 'cliffLean');
const cloth = (p: Node<'vec2'>) => texture(cloths.cloth, p);
const slopes = (p: Node<'vec2'>) => texture(cloths.slope, p).mul(2).sub(1);
type Read = [r: number, g: number, b: number, a: number];
/** `tex` at `at`, read only where `when` holds and `otherwise` elsewhere: most ground is neither cliff nor wood, and a read
 *  it does not need is half its cost. The gradients are taken before the branch, where every pixel runs. */
const readWhere = (when: Node<'bool'>, tex: THREE.Texture, at: Node<'vec2'>, otherwise: Read, layer?: number) => Fn(() => {
  const uv = at.toVar(), dx = dFdx(uv).toVar(), dy = dFdy(uv).toVar(), v = vec4(...otherwise).toVar();
  If(when, () => { v.assign((layer === undefined ? texture(tex, uv) : texture(tex, uv).depth(int(layer))).grad(dx, dy)); });
  return v;
})();

/** How turf of colour `g` drifts from yellower to bluer green, and lighter and darker, over hundreds of metres. */
export const turfDrift = (g: Node<'vec3'>, broad: Node<'vec4'>, mid: Node<'vec4'>) => {
  const warm = smoothstep(0.32, 0.68, broad.r.mul(0.6).add(mid.a.mul(0.4)));
  // Only what grows wanders so: sand and dry earth keep their own hue.
  const green = smoothstep(0.02, 0.10, g.y.sub(g.x));
  return mix(mix(vec3(0.94, 0.95, 0.97), vec3(1.05, 1.02, 0.95), warm), mix(vec3(0.80, 0.95, 1.05), vec3(1.12, 1.05, 0.82), warm), green).mul(mix(0.82, 1.14, mid.r));
};
/** Which bed the rock at `p` is cut from, 0 dark to 1 pale: beds a dozen metres thick, tilted and wandering. */
export const rockBed = (p: Node<'vec3'>, broad: Node<'vec4'>) => smoothstep(0.36, 0.66, texture(cloths.cloth, vec2(p.y.add(broad.a.mul(36)).div(150), broad.r.mul(0.35).add(0.5))).level(float(0)).r);

/** The cliff's photograph on the two upright faces at `p`, and from above as far as the rock lies `flat`, or it ran down a gentle slope like wax: `rel` its colour
 *  over its mean, `lean` along the face and up. */
function facePhoto(p: Node<'vec3'>, rocky: Node<'bool'>, wx: Node<'float'>, flat: Node<'float'>, share: Node<'float'>, drift: Node<'vec4'>) {
  const all = Fn(() => {
    const dx = dFdx(p).toVar(), dy = dFdy(p).toVar(), c = vec3(0).toVar(), l = vec2(0).toVar();
    const on = share.mul(laid as Node<'float'>).toVar();
    If(rocky.and(on.greaterThan(0.01)), () => {
      const take = (w: Node<'float'>, uv: Node<'vec2'>, ux: Node<'vec2'>, uy: Node<'vec2'>, leans = true) => If(w.greaterThan(0.1), () => {
        const m = cliffMacro(uv, ux, uy, drift);
        c.addAssign(m.c.rgb.mul(4).sub(1).mul(w)); if (leans) l.addAssign(m.d.xy.mul(2).sub(1).mul(w));
      });
      take(wx.mul(flat.oneMinus()), p.zy, dx.zy, dy.zy);
      take(wx.oneMinus().mul(flat.oneMinus()), p.xy, dx.xy, dy.xy);
      take(flat, p.xz, dx.xz, dy.xz, false);
    });
    farLean.assign(l.mul(on));
    return c.mul(on).add(1).max(0.1);
  });
  return { rel: all().toVar('cliffPhoto'), lean: farLean };
}

/**
 * `p` the world position, `n` the ground's unit normal, `g` the biome's linear ground colour, and `snow`, `arid`, `bare`,
 * `trees` (the crowns' share of the ground), `conifer` 0 to 1; `far` metres from the eye along `view`, and `roofed` how
 * far the forest's roof has taken over from single trees. Returns { albedo, normal, wood
 * (0 to 1, how much of the point is tree crowns) }.
 */
export function paintLand({ p, n, g, snow, arid, bare, trees, conifer, far, view, roofed }: Record<'p' | 'n' | 'g' | 'view', Node<'vec3'>> & Record<'snow' | 'arid' | 'bare' | 'trees' | 'conifer' | 'far' | 'roofed', Node<'float'>>) {
  // The cloth at brush sizes from a hillside to a boulder; none is a multiple of another.
  const broad = cloth(p.xz.div(610)).toVar('broad');
  const mid = cloth(p.xz.div(143).add(broad.r.mul(0.15))).toVar('mid');
  const fine = cloth(p.xz.div(31)).toVar('fine');
  const slope = float(1).sub(n.y).toVar('slope');
  const near = float(1).sub(smoothstep(200, 900, far)).toVar('nearness');

  // GRASS AND SOIL. Hue wanders between a yellower and a bluer green, and value a little, in patches.
  const warm = smoothstep(0.32, 0.68, broad.r.mul(0.6).add(mid.a.mul(0.4)));
  const red = mesaBy(arid).toVar('red') as Node<'float'>, ddx = dFdx(p).toVar('acrossX'), ddy = dFdy(p).toVar('acrossY');
  const strata = Fn(() => { const s = vec3(0).toVar(); If(red.greaterThan(0.01), () => { s.assign(bedAt(p, n, ddx, ddy)); }); return s; })().toVar('strata');
  const turf0 = painted(g.mul(turfDrift(g, broad, mid)), strata, red, slope).mul(mix(0.88, 1.1, fine.r)) as Node<'vec3'>;
  // Worn earth shows where the turf thins on a slope.
  const soil = painted(mix(c3('#987B61'), c3('#BE8A5E'), arid), strata, red, slope) as Node<'vec3'>;
  const turf = mix(turf0, soil, smoothstep(0.075, 0.2, slope.add(fine.g.sub(0.5).mul(0.12))).mul(0.42).mul(float(1).sub(snow))).toVar('turf');

  // ROCK. Read on the two upright planes it faces, so nothing smears down a cliff: ledges level across the face, a few
  // metres each, wandering; and streaks down it where water has run.
  const side = normalize(abs(n.xz).add(0.0001)).toVar('rockSide');
  const wx = side.x.mul(side.x);
  const faceX = vec2(p.z, p.y), faceZ = vec2(p.x, p.y);
  const rocky = slope.greaterThan(0.045).or(bare.greaterThan(0.01)).toVar('rocky');
  const facing = (tex: THREE.Texture, scale: Node<'vec2'>, flat: Read) => mix(readWhere(rocky.and(wx.lessThan(0.98)), tex, faceZ.mul(scale), flat), readWhere(rocky.and(wx.greaterThan(0.02)), tex, faceX.mul(scale), flat), wx);
  const onFace = (scale: Node<'vec2'>) => facing(cloths.cloth, scale, [0.5, 0.5, 0.5, 0.5]);
  const streak = onFace(vec2(1 / 46, 1 / 230)).toVar('streak');
  const lump = onFace(vec2(1 / 83, 1 / 61)).toVar('lump');
  const lift = p.y.add(lump.r.mul(5)).add(broad.a.mul(36)).toVar('lift');
  // Two sizes of ledge: beds a dozen metres thick, and the courses they are laid in.
  const ledge = sin(lift.mul(0.52)).mul(0.5).add(0.5).toVar('ledge');
  // Whole reaches of a cliff show no bedding at all: there the streaks have it.
  const bedded = smoothstep(0.34, 0.62, lump.a.mul(0.6).add(mid.a.mul(0.4))).toVar('bedded');
  const course = sin(lift.mul(1.9).add(lump.b.mul(5))).mul(0.5).add(0.5);
  // The cliff's photograph, as large as the near ground lays it far off (world/groundLook.ts), so a face keeps its cracks
  // and ledges where the loaded land gives out.
  // Water runs down a sheer face and not over rock that lies down. Near by the beds have the face, or a low sun lit it like candle wax.
  const lies = smoothstep(0.64, 0.8, n.y).toVar('rockLies');
  const photo = facePhoto(p, rocky, wx, lies, smoothstep(1100, 500, far), fine);
  // Nearer than that it is cut from the beds the near cliffs are cut from, and they run on into it.
  // In dry country they show on gentler slopes too, where no turf hides them.
  const laidIn = smoothstep(EASY_LEAN, STEEP_LEAN, n.y.sub(smoothstep(0.35, 0.7, arid).mul(0.14))).mul(smoothstep(760, 380, far)).toVar('laidIn');
  const beds = Fn(() => { const v = float(1).toVar(); If(laidIn.greaterThan(0.01), () => { v.assign(mix(1, bedShade(p, ddx, ddy), laidIn)); }); return v; })().toVar('beds');
  const unwashed = max(lies, laidIn).toVar('unwashed');
  const bareRock = (painted(rockColour(rockBed(p, broad), arid), strata, red.mul(0.85), slope) as Node<'vec3'>).mul(photo.rel).mul(mix(0.78, 1.1, mix(smoothstep(0.22, 0.72, streak.g), float(0.6), unwashed)))
    .mul(mix(1, mix(0.78, 1.06, smoothstep(0.02, 0.42, ledge)), bedded.mul(laidIn.oneMinus())))
    .mul(mix(1, mix(0.86, 1.05, smoothstep(0.05, 0.5, course)), near.mul(laidIn.oneMinus()))).mul(mix(0.38, 1.02, beds)).toVar('bareRock');
  // Moss and lichen on the kinder faces.
  const rock = mix(bareRock, mix(g.mul(0.62), bareRock, 0.35), smoothstep(0.52, 0.72, lump.b.mul(0.5).add(mid.r.mul(0.5))).mul(0.45).mul(float(1).sub(arid)).mul(float(1).sub(snow))).toVar('rock');

  const rough = mid.r.sub(0.5).mul(0.10).add(streak.g.sub(0.5).mul(0.10)).add(fine.r.sub(0.5).mul(0.05));
  // Sand lies on all of a desert but its cliffs. Up to where the land is loaded it shows its beds of stone on every slope, as the near ground does.
  const steep0 = smoothstep(0.20, 0.27, slope.add(rough).sub(smoothstep(0.68, 0.78, arid).mul(red.oneMinus()).mul(smoothstep(380, 760, far)).mul(0.2)));
  // Ledges hold turf: on ground only just steep enough for rock, the level of each ledge stays green.
  const steep = steep0.mul(float(1).sub(smoothstep(0.62, 0.9, ledge).mul(float(1).sub(smoothstep(0.24, 0.36, slope))).mul(0.8))).toVar('steep');
  // A HIGH FLANK is cut by rain into crests and gullies (farCrags.ts): crests stand bare, and snow lies in what is between.
  const alpine = smoothstep(0.12, 0.5, max(snow, bare)).mul(smoothstep(0.05, 0.16, slope)).mul(smoothstep(260, 620, far)).toVar('alpine');
  const cut = alpine.greaterThan(0.01), wide = smoothstep(0.3, 0.7, wx);
  const down = vec2(1 / CRAG_SPAN, -1.35 / CRAG_SPAN);
  const flank = mix(readWhere(cut.and(wide.lessThan(0.98)), cloths.tops, faceZ.mul(down), [0.5, 0.5, 0.5, 1], TOPS.crags), readWhere(cut.and(wide.greaterThan(0.02)), cloths.tops, faceX.mul(down), [0.5, 0.5, 0.5, 1], TOPS.crags), wide).toVar('flank');
  const crest = smoothstep(0.42, 0.6, flank.b.oneMinus().add(slope.sub(0.2).mul(0.5)).add(mid.r.sub(0.5).mul(0.3))).mul(alpine).toVar('crest');
  const stony0 = max(steep, bare.mul(smoothstep(0.02, 0.09, slope.add(rough.mul(0.6)).add(bare.mul(0.05)))));
  const stony = max(stony0, crest).toVar('stony');
  // SCREE: a pale apron of broken stone below the rock, in tongues.
  const scree = smoothstep(0.105, 0.17, slope.add(rough.mul(1.3))).mul(float(1).sub(stony)).mul(smoothstep(0.46, 0.62, streak.r.mul(0.6).add(fine.g.mul(0.4)))).mul(0.65);
  const rubble = (painted(mix(c3('#A89F90'), c3('#D3AE80'), arid), strata, red, slope) as Node<'vec3'>).mul(mix(0.85, 1.12, fine.b));

  const high = mix(rock, c3('#77716F').mul(photo.rel).mul(mix(0.8, 1.15, streak.g)), alpine.mul(arid.oneMinus()).mul(0.7));
  const land = mix(mix(turf, rubble, scree), high, stony);

  // SNOW lies where the slope lets it, thinner and streakier the steeper; its edge is crisp and follows the rock.
  const hold = float(1).sub(smoothstep(0.24, 0.56, slope.add(rough.mul(1.6)).sub(ledge.mul(0.07))));
  const drift = snow.add(mid.r.sub(0.5).mul(0.7)).add(streak.r.sub(0.5).mul(0.35)).mul(hold.mul(0.85).add(0.15)).sub(slope.mul(0.2));
  const white = smoothstep(0.36, 0.44, drift).mul(crest.oneMinus()).toVar('white');
  const capped = mix(land, vec3(0.86, 0.90, 0.97).mul(mix(0.94, 1.03, mid.r)), white);

  // SAND along the water, darker where it is wet.
  const shore = p.y.add(mid.r.sub(0.5).mul(2.4)).add(slope.mul(5));
  const sand = float(1).sub(smoothstep(FAR_SEA_Y + 1.7, FAR_SEA_Y + 2.7, shore)).mul(float(1).sub(steep)).mul(float(1).sub(varying(waterKind(positionWorld.xz).z.mul(bogShore), 'vBog'))).mul(goldShore).toVar('sand'); // no beach on a swamp
  const beach = mix(capped, c3('#F0D6A8').mul(mix(0.92, 1.05, fine.r)).mul(mix(0.72, 1, smoothstep(FAR_SEA_Y + 0.1, FAR_SEA_Y + 0.9, p.y))), sand);
  // Under water: sand near the shore, silt and weed below.
  const deep = float(1).sub(smoothstep(FAR_SEA_Y - 8, FAR_SEA_Y - 1.5, p.y));
  // Grass keeps its nap all the way out (farSward.ts). A desert, a mesa or a beach is known by its colour: sand has twice the blue for its green.
  const green = max(smoothstep(0.35, 0.5, g.z.div(max(g.y, 1e-3))).oneMinus(), flowering(g as Vec3));
  const sward = farSward({ p, n, dx: dFdx(p).toVar() as Vec3, dy: dFdy(p).toVar() as Vec3, far, grown: green.mul(max(stony, scree).oneMinus()).mul(white.oneMinus()).mul(sand.oneMinus()).mul(deep.oneMinus()) as Float, land: g as Vec3 });
  const albedo = mix(beach, mix(c3('#A79A72'), c3('#6E8259'), mid.r), deep).mul(sward.tint).mul(mix(1, flank.a, alpine)).toVar('landAlbedo');

  // THE SHAPE the light sees: the cloth's slopes, gentle on turf, hard on rock.
  const s1 = slopes(p.xz.div(143).add(broad.r.mul(0.15)));
  const s2 = facing(cloths.slope, vec2(1 / 46, 1 / 115), [0.5, 0.5, 0.5, 0.5]).mul(2).sub(1).toVar();
  const s3 = slopes(p.xz.div(57));
  const craggy = stony.mul(float(1).sub(white.mul(0.6))).toVar('craggy');
  // Along the face the streaks' slopes turn it left and right; each ledge turns its lip up and its foot down.
  const lean = vec3(side.y.mul(photo.lean.x), photo.lean.y, side.x.mul(photo.lean.x)).mul(1.2);
  const across = vec3(side.y.mul(s2.b), 0, side.x.mul(s2.b).negate()).mul(unwashed.mul(-0.65).add(0.75)).add(vec3(0, s2.a.mul(0.25).sub(cos(lift.mul(0.52)).mul(bedded).mul(0.2)), 0));
  const bump = vec3(s1.r, 0, s1.g).mul(mix(0.16, 0.34, max(white, craggy))).add(vec3(s1.b, 0, s1.a).mul(craggy.mul(0.42)))
    .add(vec3(s3.b, 0, s3.a).mul(near.mul(0.07))).add(across.add(lean).mul(craggy));
  const lay = flank.rg.mul(2).sub(1).mul(alpine).mul(1.5), falls = n.xz.div(max(slope.mul(2).sqrt(), 0.05));
  const gullies = vec3(side.y.mul(lay.x), 0, side.x.mul(lay.x)).add(vec3(falls.x.mul(lay.y), lay.y.mul(-0.6), falls.y.mul(lay.y)));
  const normal = normalize(n.add(bump).add(sward.bend).add(gullies)).toVar('landNormal');

  // THE ROOF OF THE FOREST, where the single trees have given out: crowns seen from outside and above. A wood seen low
  // along its slope closes up, as trees stand in front of one another.
  const graze = max(dot(view, n), 0.08);
  const closed = float(1).sub(exp(trees.negate().mul(2.1).div(graze.add(0.12)))).toVar('closed');
  // Its picture is laid on from above, so down a steep face the crowns would run like paint.
  const wood = closed.mul(float(1).sub(stony)).mul(float(1).sub(sand)).mul(smoothstep(0.6, 0.78, n.y)).toVar('wood');
  const wooded = roofed.greaterThan(0.001).and(trees.greaterThan(0.004)).toVar('wooded');
  const roof = readWhere(wooded, cloths.tops, p.xz.div(ROOF_SPAN), [0.5, 0.5, 0, 1], TOPS.crowns).toVar('roof');
  const roof2 = readWhere(wooded, cloths.tops, vec2(p.x.mul(0.83).sub(p.z.mul(0.56)), p.x.mul(0.56).add(p.z.mul(0.83))).div(ROOF_SPAN * 1.31).add(0.37), [0.5, 0.5, 0, 1], TOPS.crowns).toVar('roof2');
  const top = max(roof.b, roof2.b);
  const crown = mix(roof.rg, roof2.rg, smoothstep(-0.05, 0.05, roof2.b.sub(roof.b))).mul(2).sub(1);
  // Dense wood is crowns nearly everywhere with dark gaps between; thin wood is crowns here and there over grass.
  const shown = smoothstep(0.02, 0.14, top.sub(float(1).sub(wood).mul(0.72)).sub(mid.a.sub(0.5).mul(0.25))).mul(smoothstep(0.02, 0.2, wood)).toVar('shown');
  // A drier or a wetter land's trees follow its ground's hue.
  const broadleaf = crowns.oak.mul(mix(vec3(1), g.div(FOREST_GROUND), 0.6)).mul(mix(vec3(0.86, 0.97, 1), vec3(1.16, 1.06, 0.8), warm));
  const needles = mix(crowns.pine, crowns.snowpine, snow);
  const leaves = woodInBlossom(mix(broadleaf, needles, conifer), smoothstep(0.35, 0.65, mid.a)).mul(mix(0.78, 1.18, fine.a)).mul(mix(0.42, 1.12, smoothstep(0.1, 0.95, top))).mul(wine);
  const floorShade = mix(1, 0.42, wood);
  return {
    albedo, normal, white, stony, glow: sward.glow,
    roofed: {
      wood,
      glow: livingAt(() => vec4(landHue(p.xz.mul(1.7) as unknown as Vec2).mul(breathes(p.xz as unknown as Vec2)), 0)).rgb.mul(shown).mul(smoothstep(0.2, 0.95, top)), // in the night without end the woods shine
      albedo: mix(albedo.mul(floorShade), leaves, shown),
      normal: normalize(mix(normal, normalize(n.add(vec3(crown.x, 0.25, crown.y).mul(1.25))), shown)),
    },
  };
}
