import {
  texture, vec2, vec3, float, abs, dot, exp, max, mix, normalize, smoothstep, sin,
} from 'three/tsl';
import { cloths } from './farLandMaps.js';
import { ROOF_SPAN } from './farTextures.js';
import { FAR_SEA_Y } from './farLevels.js';
import { hexLinear, FAR_TREE } from './farPalette.js';

// The far land's paint: a point's biome colour, slope and height in, a painted surface out. Biomes lie in broad brush
// patches; steep ground is rock, laid in ledges and combed by water; loose stone gathers under it; snow keeps to what
// is flat enough to hold it, with a crisp edge; sand runs along the water. Only the WebGPU path imports this module.

const c3 = (hex) => vec3(...hexLinear(hex));
const cloth = (p) => texture(cloths.cloth, p);
const slopes = (p) => texture(cloths.slope, p).mul(2).sub(1);

/**
 * `p` the world position, `n` the ground's unit normal, `g` the biome's linear ground colour, and `snow`, `arid`, `bare`,
 * `trees` (the crowns' share of the ground), `conifer` 0 to 1; `far` metres from the eye. Returns { albedo, normal, wood
 * (0 to 1, how much of the point is tree crowns) }.
 */
export function paintLand({ p, n, g, snow, arid, bare, trees, conifer, far, view }) {
  // The cloth at brush sizes from a hillside to a boulder; none is a multiple of another.
  const broad = cloth(p.xz.div(610)).toVar('broad');
  const mid = cloth(p.xz.div(143).add(broad.r.mul(0.15))).toVar('mid');
  const fine = cloth(p.xz.div(31)).toVar('fine');
  const slope = float(1).sub(n.y).toVar('slope');
  const near = float(1).sub(smoothstep(200, 900, far)).toVar('nearness');

  // GRASS AND SOIL. Hue wanders between a yellower and a bluer green, and value a little, in patches.
  const warm = smoothstep(0.32, 0.68, broad.r.mul(0.6).add(mid.a.mul(0.4)));
  const turf = g.mul(mix(vec3(0.80, 0.95, 1.05), vec3(1.12, 1.05, 0.82), warm)).toVar('turf');
  turf.mulAssign(mix(0.82, 1.14, mid.r).mul(mix(0.92, 1.08, fine.r)));
  // Worn earth shows where the turf thins on a slope.
  const soil = mix(c3('#8B6F4C'), c3('#B98455'), arid);
  turf.assign(mix(turf, soil, smoothstep(0.075, 0.17, slope.add(fine.g.sub(0.5).mul(0.09))).mul(0.42).mul(float(1).sub(snow))));

  // ROCK. Read on the two upright planes it faces, so nothing smears down a cliff: ledges level across the face, a few
  // metres each, wandering; and streaks down it where water has run.
  const side = normalize(abs(n.xz).add(0.0001)).toVar('rockSide');
  const wx = side.x.mul(side.x);
  const faceX = vec2(p.z, p.y), faceZ = vec2(p.x, p.y);
  const onFace = (scale) => mix(cloth(faceZ.mul(scale)), cloth(faceX.mul(scale)), wx);
  const streak = onFace(vec2(1 / 38, 1 / 260)).toVar('streak');
  const lump = onFace(vec2(1 / 71, 1 / 47)).toVar('lump');
  const lift = p.y.add(lump.r.mul(16)).add(broad.a.mul(26));
  const layer = cloth(vec2(lift.div(118), broad.r.mul(0.3))).toVar('layer'); // the strata's own colours, up the cliff
  const ledge = sin(lift.mul(0.62)).mul(0.5).add(0.5);
  const grey = mix(c3('#8A8178'), c3('#AFA698'), layer.r);
  const rust = mix(c3('#A9673F'), c3('#DDB27C'), layer.r);
  const rock = mix(grey, rust, arid).toVar('rock');
  rock.mulAssign(mix(0.74, 1.16, smoothstep(0.25, 0.8, streak.g)));
  rock.mulAssign(mix(0.80, 1.10, smoothstep(0.1, 0.5, ledge)));
  // Moss and lichen on the kinder faces.
  rock.assign(mix(rock, mix(g.mul(0.62), rock, 0.35), smoothstep(0.52, 0.72, lump.b.mul(0.5).add(mid.r.mul(0.5))).mul(0.5).mul(float(1).sub(arid)).mul(float(1).sub(snow))));

  const rough = mid.r.sub(0.5).mul(0.10).add(streak.g.sub(0.5).mul(0.10)).add(fine.r.sub(0.5).mul(0.05));
  const steep = smoothstep(0.20, 0.27, slope.add(rough)).toVar('steep');
  // Ledges hold turf: on ground only just steep enough for rock, the level of each ledge stays green.
  steep.mulAssign(float(1).sub(smoothstep(0.62, 0.9, ledge).mul(float(1).sub(smoothstep(0.24, 0.36, slope))).mul(0.8)));
  const stony = max(steep, bare.mul(smoothstep(0.02, 0.09, slope.add(rough.mul(0.6)).add(bare.mul(0.05))))).toVar('stony');
  // SCREE: a pale apron of broken stone below the rock, in tongues.
  const scree = smoothstep(0.105, 0.17, slope.add(rough.mul(1.3))).mul(float(1).sub(stony)).mul(smoothstep(0.46, 0.62, streak.r.mul(0.6).add(fine.g.mul(0.4)))).mul(0.65);
  const rubble = mix(c3('#A89F90'), c3('#D3AE80'), arid).mul(mix(0.85, 1.12, fine.b));

  const albedo = mix(mix(turf, rubble, scree), rock, stony).toVar('landAlbedo');

  // SNOW lies where the slope lets it, thinner and streakier the steeper; its edge is crisp and follows the rock.
  const hold = float(1).sub(smoothstep(0.17, 0.42, slope.add(rough.mul(1.4))));
  const drift = snow.add(mid.r.sub(0.5).mul(0.7)).add(streak.r.sub(0.5).mul(0.35)).mul(hold.mul(0.75).add(0.25)).sub(slope.mul(0.55));
  const white = smoothstep(0.36, 0.44, drift).toVar('white');
  albedo.assign(mix(albedo, vec3(0.86, 0.90, 0.97).mul(mix(0.94, 1.03, mid.r)), white));

  // SAND along the water, darker where it is wet.
  const shore = p.y.add(mid.r.sub(0.5).mul(2.4)).add(slope.mul(5));
  const sand = float(1).sub(smoothstep(FAR_SEA_Y + 1.7, FAR_SEA_Y + 2.7, shore)).mul(float(1).sub(steep)).toVar('sand');
  albedo.assign(mix(albedo, c3('#E6D3A0').mul(mix(0.92, 1.05, fine.r)).mul(mix(0.72, 1, smoothstep(FAR_SEA_Y + 0.1, FAR_SEA_Y + 0.9, p.y))), sand));

  // THE SHAPE the light sees: the cloth's slopes, gentle on turf, hard on rock.
  const s1 = slopes(p.xz.div(143).add(broad.r.mul(0.15)));
  const s2 = mix(slopes(faceZ.mul(vec2(1 / 38, 1 / 130))), slopes(faceX.mul(vec2(1 / 38, 1 / 130))), wx).toVar();
  const s3 = slopes(p.xz.div(57));
  const across = vec3(side.y.mul(s2.b), s2.a.mul(0.6), side.x.mul(s2.b));
  const bump = vec3(s1.r, 0, s1.g).mul(mix(0.16, 0.30, white)).add(vec3(s3.b, 0, s3.a).mul(near.mul(0.07)))
    .add(across.mul(stony.mul(float(1).sub(white.mul(0.7))).mul(0.62)));
  const normal = normalize(n.add(bump)).toVar('landNormal');

  // THE ROOF OF THE FOREST, where the single trees have given out: crowns seen from outside and above. A wood seen low
  // along its slope closes up, as trees stand in front of one another.
  const graze = max(dot(view, n), 0.08);
  const closed = float(1).sub(exp(trees.negate().mul(2.1).div(graze.add(0.12)))).toVar('closed');
  const wood = closed.mul(float(1).sub(stony)).mul(float(1).sub(sand)).toVar('wood');
  const roof = texture(cloths.roof, p.xz.div(ROOF_SPAN)).toVar('roof');
  const roof2 = texture(cloths.roof, vec2(p.x.mul(0.83).sub(p.z.mul(0.56)), p.x.mul(0.56).add(p.z.mul(0.83))).div(ROOF_SPAN * 1.31).add(0.37)).toVar('roof2');
  const top = max(roof.b, roof2.b);
  const crown = mix(roof.rg, roof2.rg, smoothstep(-0.05, 0.05, roof2.b.sub(roof.b))).mul(2).sub(1);
  // Dense wood is crowns nearly everywhere with dark gaps between; thin wood is crowns here and there over grass.
  const shown = smoothstep(0.02, 0.14, top.sub(float(1).sub(wood).mul(0.72)).sub(mid.a.sub(0.5).mul(0.25))).toVar('shown');
  const broadleaf = g.mul(vec3(0.60, 0.76, 0.52)).mul(mix(vec3(0.86, 0.97, 1), vec3(1.16, 1.06, 0.8), warm));
  const needles = mix(c3(FAR_TREE.pine.crown), c3('#93AEB4'), snow.mul(0.75));
  const leaves = mix(broadleaf, needles, conifer).mul(mix(0.78, 1.18, fine.a)).mul(mix(0.42, 1.12, smoothstep(0.1, 0.95, top)));
  const floorShade = mix(1, 0.42, wood);
  return {
    albedo, normal, white, stony,
    roofed: {
      wood,
      albedo: mix(albedo.mul(floorShade), leaves, shown),
      normal: normalize(mix(normal, normalize(n.add(vec3(crown.x, 0.25, crown.y).mul(1.25))), shown)),
    },
  };
}
