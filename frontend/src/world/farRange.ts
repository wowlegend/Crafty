// The great range on the horizon: mountains three to nine kilometres off, past the farthest land the game draws. They were
// raised and worn down by rain beforehand, and painted once, all the way round, as they stand from the middle of the world
// (scripts/art/bake-range.py): one picture holds their colour and how clear the air before them is, the other how much sun
// reaches each spot at four hours of its day, shadows of ridge on ridge and all. So a frame reads two pictures a point, and
// the light still walks over them from morning to evening.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraPosition, dot, float, max, min, mix, mrt, normalize, positionLocal, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { fromAfarNode, intoRim, throughAirNode } from '../render/heightFogNode.ts';
import { sendFrom } from '../render/goldWave.ts';
import type { Float, Vec3 } from '../types/nodes.ts';
import { cloths } from './farLandMaps.ts';
import { hexLinear } from './farPalette.ts';
import { skyFrameRef } from '../render/mood.ts';
import { RANGE_HIGH, RANGE_LOW, rangeHere, rangeHides, rangeLight, rangeLit, rangePicture } from '../render/rangeLook.ts';
import { packPhoto } from '../render/packPictures.ts';
import { rangeFile } from '../render/small.ts';
import { takeAhead } from '../render/fetchAhead.ts';
import { shown } from '../utils/turns.ts';
import { CROWN, crownLive, crownShape, toward, wayToCrown } from './crown.ts';
import { fallsMaterial, fallsShape } from './crownFalls.ts';
import { createCrownDust, crownOn, looseNode, ringsNode, struck, tellStruck } from './crownFall.ts';

/** The shares of the light's half day the pictures were lit at, and the sun's bearing at its noon. */
const KEYS = [0.07, 0.35, 0.65, 0.93] as const, NOON = Math.atan2(-55, -52);
/** Past the last of the land (FAR_REACH) and inside what the camera sees. */
const AWAY = 2930;
/** How high the range stands round the horizon from north by east, hundredths of the band: what lies over it is sky, and is not drawn. */
const TOPS = [
  36, 32, 29, 29, 29, 29, 34, 35, 35, 33, 33, 30, 32, 32, 32, 29, 23, 23, 35, 40, 40, 40, 38, 38, 38, 33, 34, 34, 33, 30, 26, 24,
  23, 18, 19, 19, 18, 15, 17, 20, 23, 25, 25, 25, 20, 21, 21, 20, 19, 19, 14, 13, 19, 22, 22, 25, 26, 26, 25, 25, 25, 25, 35, 41,
  45, 45, 44, 42, 44, 52, 56, 70, 76, 76, 75, 72, 72, 68, 63, 63, 48, 44, 35, 42, 42, 42, 34, 32, 32, 31, 24, 22, 26, 26, 25, 23,
  21, 21, 19, 17, 20, 25, 29, 31, 31, 24, 24, 24, 20, 18, 20, 21, 21, 22, 23, 31, 31, 41, 62, 70, 77, 92, 92, 91, 87, 73, 65, 46,
] as const;
const ROWS = 5, FADE_IN = 1.5;
/** How far from a break its gold is told, degrees (scripts/art/bake-range.py EDGE). */
const EDGE = 0.6;

function band() {
  const n = TOPS.length, place: number[] = [], at: number[] = [], index: number[] = [];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= ROWS; j++) {
      const v = (j / ROWS) * (TOPS[i % n]! / 100);
      place.push(...toward([(i / n) * 360, RANGE_LOW + (RANGE_HIGH - RANGE_LOW) * v], AWAY));
      at.push(i / n, 1 - v);
      if (i < n && j < ROWS) {
        const a = i * (ROWS + 1) + j, b = a + ROWS + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2));
  g.setIndex(index);
  return g;
}

/** How far under the horizon the plain is drawn, degrees, how high the land lies on the whole, and how far off the last of it is, metres. It reaches a little over the horizon, behind the feet of the mountains, or the sky's bright rim shows under them. */
const UNDER = 24, LEVEL = 44, LAST = 9000;
/** The land between the last the game draws and the foot of the range: a plain of woods, meadows and lakes, worked out from the way the eye looks.
 *  From a height there was the sky's own white there, in a band with an edge like a ruler's. */
function plain(key: Node<'vec3'>, sky: Node<'vec3'>) {
  const n = 48, place: number[] = [], index: number[] = [], rows = [2, 0.5, 0, -1.5, -5, -UNDER];
  for (let i = 0; i <= n; i++) for (const [j, row] of rows.entries()) {
    const round = (i / n) * Math.PI * 2, up = THREE.MathUtils.degToRad(row);
    place.push(Math.sin(round) * Math.cos(up) * AWAY, Math.sin(up) * AWAY, -Math.cos(round) * Math.cos(up) * AWAY);
    if (i < n && j < rows.length - 1) { const a = i * rows.length + j, b = a + rows.length; index.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setIndex(index);
  const c = (hex: string) => vec3(...hexLinear(hex));
  const dir = normalize(varying(positionLocal)), over = max(cameraPosition.y.sub(LEVEL), 3), d = min(over.div(max(dir.y.negate(), 0.0001)), LAST).toVar();
  const at = cameraPosition.add(dir.mul(d)).toVar(), broad = texture(cloths.cloth, at.xz.div(5200)), mid = texture(cloths.cloth, at.xz.div(1300));
  // Toward its last mile one wood runs into the next, and past it every look down a line would meet the same tree.
  const one = smoothstep(LAST * 0.4, LAST * 0.85, d).toVar(), told = (of: Float, whole: number) => mix(of, float(whole), one);
  const wood = told(smoothstep(0.4, 0.6, broad.r.mul(0.6).add(mid.a.mul(0.4))), 0.6), lake = told(smoothstep(0.66, 0.7, broad.a.mul(0.75).add(mid.r.mul(0.25))), 0.08);
  const land = mix(mix(c('#8FB04E'), c('#4C6E34'), wood).mul(mix(float(0.75), float(1.1), told(mid.g, 0.5))).mul(key.mul(0.62).add(sky)), sky.mul(1.1), lake);
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  // The feet of the mountains stand in the sky's rim, and the plain runs out into the same: from a height its own haze was another colour there, in a line.
  material.colorNode = vec4(intoRim(throughAirNode(land, at, cameraPosition), dir as unknown as Vec3, smoothstep(-0.06, -0.002, dir.y).mul(0.8) as unknown as Float), smoothstep(-0.033, -0.008, dir.y.negate()));
  material.mrtNode = mrt({ velocity: vec4(0) });
  material.name = 'far plain';
  return Object.assign(new THREE.Mesh(g, material), { name: 'far-plain', renderOrder: -2, frustumCulled: false });
}

/** How much of each hour's light the key light at `dir` throws: it goes from one side of its noon to the other, a quarter turn each way. */
export function hoursOf(dir: readonly number[], out: THREE.Vector4): THREE.Vector4 {
  const round = Math.atan2(dir[0]!, dir[2]!) - NOON, off = Math.atan2(Math.sin(round), Math.cos(round)) / (Math.PI / 2);
  const t = Math.acos(THREE.MathUtils.clamp(off, -1, 1)) / Math.PI;
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1]!) i += 1;
  const k = THREE.MathUtils.clamp((t - KEYS[i]!) / (KEYS[i + 1]! - KEYS[i]!), 0, 1);
  return out.set(0, 0, 0, 0).setComponent(i, 1 - k).setComponent(i + 1, k);
}

const loader = new THREE.TextureLoader();
async function picture(name: Parameters<typeof rangeFile>[0]) {
  const file = rangeFile(name), early = await takeAhead(file);
  // Read out as a bitmap it is unpacked off the page; as an <img> it was while the card took it, and the page stood.
  const plain = early ? new THREE.Texture(await createImageBitmap(new Blob([early]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })) : await loader.loadAsync(file) as unknown as THREE.Texture<ImageBitmap>;
  Object.assign(plain, { name: `range ${name}`, flipY: false, wrapS: THREE.RepeatWrapping, anisotropy: 2, needsUpdate: true });
  return packPhoto(plain);
}

interface FarRange { mesh: THREE.Object3D; follow(eye: THREE.Vector3, delta: number): void; dispose(): void }
export function createFarRange(): FarRange {
  const { hours, last, peak, from, key, sky } = rangeLight;
  const none = rangePicture.value, sunny = new THREE.Texture(), lits: { value: THREE.Texture }[] = [];
  rangeHere.value = 0;
  const seams = texture(new THREE.Texture()), mended = uniform(0), time = uniform(0), gold = uniform(0);
  const dir = normalize(varying(positionLocal)), low = smoothstep(0.075, -0.004, dir.y);
  /** What stands at a point of the picture, `deep` in the broken stone, 0 on its face. */
  const material = (deep: Float | null) => {
    const painted = rangePicture.sample(uv()), lit = texture(sunny, uv());
    lits.push(lit);
    // A ridge's edge is half sky, which would read as thick air and draw a pale line along it: the air is read a little lower.
    const within = rangePicture.sample(uv().add(vec2(0, 4 / 512)));
    // The gold: along a crack as far as it has risen, and at the break itself, where it holds the pieces up from the first.
    const east = uv().x.mul(360), over = east.add(step(east, 180).mul(360)).sub(CROWN.from).div(CROWN.to - CROWN.from).toVar(), seam = seams.sample(vec2(over, uv().y));
    const crack = seam.x.mul(smoothstep(-0.05, 0.02, mended.mul(0.72).add(0.34).sub(seam.y)));
    const off = seam.z.sub(0.5).abs().mul(2 * EDGE).toVar(), rim = max(smoothstep(0.085, 0.035, off), off.mul(-5).exp().mul(0.42));
    const shines = max(crack, rim.mul(mended.mul(0.45).add(0.55))).toVar(), heart = smoothstep(0.55, 0.95, shines).toVar();
    const blow = ringsNode(over.mul(CROWN.to - CROWN.from).add(CROWN.from), mix(float(RANGE_HIGH), float(RANGE_LOW), uv().y)).toVar();
    const breath = sin(time.mul(0.6).add(uv().y.mul(9))).mul(0.12).add(1);
    const glow = mix(vec3(1.3, 0.7, 0.12).mul(min(shines, 0.5).pow(1.5)), vec3(2.6, 1.62, 0.42), heart).mul(gold).mul(breath).mul(blow.add(1));
    // Both pictures hold square roots, so that eight bits do for the dark gullies too.
    const albedo = painted.rgb.mul(painted.rgb), sun = dot(lit.mul(lit), hours) as Float;
    // From high up the land's edge lies under the horizon: the foot of the range goes into the air there, not to a cut.
    const clean = max(painted.a, max(within.a, 0.35)).mul(smoothstep(-0.0165, 0.004, dir.y)).pow(mix(30, 1, rangeHere)) // it comes out of the haze
      .pow(float(1).sub(smoothstep(0, 0.3, over).mul(smoothstep(1, 0.7, over)).mul(0.5))); // and the great mountain stands out of it
    const rays = key as unknown as Node<'vec3'>, dome = sky as unknown as Node<'vec3'>, light = rays.mul(sun).add(dome).add((peak as unknown as Node<'vec3'>).mul(dot(lit.mul(lit), last).mul(0.84).add(0.16)).mul(smoothstep(from, from.add(0.09), dir.y))).add(vec3(1, 0.55, 0.16).mul(blow).mul(0.4)), shade = rays.mul(0.12).add(dome);
    const stone = deep ? albedo.mul(mix(float(1), float(0.3), deep)).mul(mix(light, shade, deep)) : albedo.mul(light);
    const gilt = deep ? glow.add(vec3(0.8, 0.44, 0.08).mul(gold).mul(smoothstep(0.55, 0.1, deep)).mul(smoothstep(0, 0.1, deep))) : glow;
    const seen = fromAfarNode(stone.mul(heart.mul(0.7).oneMinus()), dir, clean, low);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: deep ? THREE.DoubleSide : THREE.FrontSide });
    m.colorNode = vec4(seen.rgb.add(gilt.mul(clean).mul(seen.a)), seen.a.mul(deep ? max(rangeHides(painted.a), step(0.05, deep)) : rangeHides(painted.a).mul(smoothstep(0.48, 0.52, seam.z)).mul(smoothstep(0, 0.024, dir.y))).mul(rangeHere));
    // It goes with the eye as the dome does: the sky's motion is right for it, and it takes no part in the mask of what the temporal filter leaves alone.
    m.mrtNode = mrt({ velocity: vec4(0) });
    m.name = 'far range';
    return m;
  };
  const mesh = new THREE.Mesh(band(), material(null));
  Object.assign(mesh, { name: 'far-range', renderOrder: -1, frustumCulled: false, visible: false });
  // The pieces of the great mountain's crown (crown.ts), each hanging, and stirring a little, until it is home.
  const piece = attribute<'vec3'>('piece', 'vec3'), loose = looseNode(piece.x, mended as unknown as Float);
  const crown = new THREE.Mesh(crownShape(AWAY), material(varying(piece.z) as unknown as Float)), { material: own } = crown;
  const drift = vec3(sin(time.mul(0.23).add(piece.y)).mul(5), sin(time.mul(0.31).add(piece.y.mul(1.7))).mul(11), sin(time.mul(0.19).add(piece.y.mul(2.3))).mul(5));
  own.positionNode = mix(positionLocal, attribute<'vec3'>('apart', 'vec3').add(drift), loose);
  Object.assign(crown, { name: 'far-crown', renderOrder: -0.9, frustumCulled: false, visible: false });
  // The water that runs from them: its head goes with its piece, and its foot stays where it falls.
  const falls = new THREE.Mesh(fallsShape(AWAY), fallsMaterial({
    rays: key as unknown as Vec3, dome: sky as unknown as Vec3, time: time as unknown as Float, loose, gold: gold as unknown as Float, here: rangeHere as unknown as Float, low,
    place: mix(positionLocal, attribute<'vec3'>('apart', 'vec3').add(drift.mul(piece.z)), loose),
  }));
  Object.assign(falls, { name: 'far-falls', renderOrder: -0.8, frustumCulled: false, visible: false });
  const dust = createCrownDust(AWAY, { rays: key as unknown as Vec3, dome: sky as unknown as Vec3, low });
  const under = plain(key as unknown as Node<'vec3'>, sky as unknown as Node<'vec3'>), both = new THREE.Group().add(under, mesh, crown, falls, dust.mesh);

  let worn: THREE.Texture[] = [], gone = false;
  shown().then(() => Promise.all([picture('paint'), picture('light'), picture('seams')])).then((came) => { // the first picture of the world waits for nothing it can do without
    if (gone) { for (const t of came) t.dispose(); return; }
    worn = came;
    rangePicture.value = came[0]!; seams.value = came[2]!;
    for (const l of [...lits, rangeLit]) l.value = came[1]!;
    mesh.visible = crown.visible = falls.visible = true;
  }, (error) => console.warn('The horizon stays without its mountains:', error));

  return {
    mesh: both,
    follow(eye, delta) {
      const f = skyFrameRef.current;
      both.position.copy(eye);
      hoursOf(f.keyDir, hours.value);
      hoursOf(f.sunDir, last.value); // the last sun, or the first, is on the peaks while the moon is the light on the land
      peak.value.copy(f.afterglow.peak).multiplyScalar(1 / Math.PI);
      from.value = f.afterglow.high;
      key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI);
      sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
      sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
      time.value += delta;
      mended.value = crownOn(mended.value, crownLive.mended, delta);
      if (struck.since === 0 && !struck.all) sendFrom(eye.x, eye.z, wayToCrown()); // as a piece comes home, light runs out from the mountain over the whole land
      tellStruck();
      dust.tell();
      gold.value = 1.7 - 0.6 * f.daylight;
      if (mesh.visible) rangeHere.value = (window as { __craftySkyAtOnce?: boolean }).__craftySkyAtOnce ? 1 : Math.min(1, rangeHere.value + delta / FADE_IN);
    },
    dispose() { gone = true; rangeHere.value = 0; rangePicture.value = rangeLit.value = none; for (const m of [mesh, crown, falls, under, dust.mesh]) { m.geometry.dispose(); m.material.dispose(); } for (const t of worn) t.dispose(); },
  };
}
