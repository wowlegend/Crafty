// The great range on the horizon: mountains three to nine kilometres off, past the farthest land the game draws. They were
// raised and worn down by rain beforehand, and painted once, all the way round, as they stand from the middle of the world
// (scripts/art/bake-range.py): one picture holds their colour and how clear the air before them is, the other how much sun
// reaches each spot at four hours of its day, shadows of ridge on ridge and all. So a frame reads two pictures a point, and
// the light still walks over them from morning to evening.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { dot, max, mix, mrt, normalize, positionLocal, smoothstep, texture, uniform, uv, varying, vec2, vec4 } from 'three/tsl';
import { fromAfarNode } from '../render/heightFogNode.ts';
import { skyFrameRef } from '../render/mood.ts';
import { RANGE_HIGH, RANGE_LOW, rangeHere, rangeHides, rangePicture } from '../render/rangeLook.ts';
import { packPhoto } from '../render/packPictures.ts';
import { SMALL } from '../render/sward/swardShaders.ts';
import { shown } from '../utils/turns.ts';
import light from './range/light.avif?url';
import lightSmall from './range/light.small.avif?url';
import paint from './range/paint.avif?url';
import paintSmall from './range/paint.small.avif?url';

const FILES = { light: SMALL ? lightSmall : light, paint: SMALL ? paintSmall : paint };

/** The shares of the light's half day the pictures were lit at, and the sun's bearing at its noon. */
const KEYS = [0.07, 0.35, 0.65, 0.93] as const, NOON = Math.atan2(-55, -52);
/** Past the last of the land (FAR_REACH) and inside what the camera sees. */
const AWAY = 2930;
/** How high the range stands round the horizon from north by east, hundredths of the band: what lies over it is sky, and is not drawn. */
const TOPS = [
  41, 41, 41, 39, 37, 45, 69, 77, 84, 88, 88, 87, 80, 80, 75, 64, 41, 28, 41, 47, 47, 47, 45, 46, 46, 39, 39, 39, 38, 35, 30, 28,
  27, 23, 22, 22, 22, 18, 20, 24, 27, 29, 30, 30, 23, 24, 24, 24, 23, 23, 17, 15, 24, 26, 26, 29, 31, 31, 30, 30, 30, 30, 41, 48,
  54, 54, 53, 51, 52, 60, 66, 82, 90, 90, 89, 84, 84, 80, 74, 74, 58, 52, 42, 49, 50, 50, 39, 38, 38, 36, 29, 26, 30, 30, 29, 27,
  25, 24, 23, 20, 24, 30, 35, 37, 37, 29, 29, 28, 24, 22, 24, 24, 24, 24, 24, 23, 22, 26, 42, 42, 42, 47, 51, 51, 51, 45, 43, 41,
] as const;
const ROWS = 5, FADE_IN = 4;

function band() {
  const n = TOPS.length, place: number[] = [], at: number[] = [], index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const round = (i / n) * Math.PI * 2;
    for (let j = 0; j <= ROWS; j++) {
      const v = (j / ROWS) * (TOPS[i % n]! / 100), up = THREE.MathUtils.degToRad(RANGE_LOW + (RANGE_HIGH - RANGE_LOW) * v);
      place.push(Math.sin(round) * Math.cos(up) * AWAY, Math.sin(up) * AWAY, -Math.cos(round) * Math.cos(up) * AWAY);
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
async function picture(name: keyof typeof FILES) {
  const plain = await loader.loadAsync(FILES[name]) as unknown as THREE.Texture<ImageBitmap>;
  Object.assign(plain, { name: `range ${name}`, flipY: false, wrapS: THREE.RepeatWrapping, anisotropy: 2 });
  return packPhoto(plain);
}

export interface FarRange { mesh: THREE.Mesh<THREE.BufferGeometry, MeshBasicNodeMaterial>; follow(eye: THREE.Vector3, delta: number): void; dispose(): void }
export function createFarRange(): FarRange {
  const hours = uniform(new THREE.Vector4()), key = uniform(new THREE.Color()), sky = uniform(new THREE.Color());
  const none = rangePicture.value;
  rangeHere.value = 0;
  const painted = rangePicture.sample(uv()), lit = texture(new THREE.Texture(), uv());
  // A ridge's edge is half sky, which would read as thick air and draw a pale line along it: the air is read a little lower.
  const within = rangePicture.sample(uv().add(vec2(0, 4 / 512)));
  // Both pictures hold square roots, so that eight bits do for the dark gullies too.
  const albedo = painted.rgb.mul(painted.rgb), sun = dot(lit.mul(lit), hours);
  const dir = normalize(varying(positionLocal)), low = smoothstep(0.075, -0.004, dir.y);
  // From high up the land's edge lies under the horizon: the foot of the range goes into the air there, not to a cut.
  const clean = max(painted.a, max(within.a, 0.35)).mul(smoothstep(-0.0165, 0.004, dir.y)).pow(mix(30, 1, rangeHere)); // it comes out of the haze
  const seen = fromAfarNode(albedo.mul(key.mul(sun).add(sky)), dir, clean, low);
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  material.colorNode = vec4(seen.rgb, seen.a.mul(rangeHides(painted.a)).mul(rangeHere));
  // It goes with the eye as the dome does: the sky's motion is right for it, and it takes no part in the mask of what the temporal filter leaves alone.
  material.mrtNode = mrt({ velocity: vec4(0) });
  material.name = 'far range';
  const mesh = new THREE.Mesh(band(), material);
  Object.assign(mesh, { name: 'far-range', renderOrder: -1, frustumCulled: false, visible: false });

  let worn: THREE.Texture[] = [], gone = false;
  shown().then(async () => [await picture('paint'), await picture('light')]).then((came) => { // the first picture of the world waits for nothing it can do without
    if (gone) { for (const t of came) t.dispose(); return; }
    worn = came;
    rangePicture.value = came[0]!; lit.value = came[1]!;
    mesh.visible = true;
  }, (error) => console.warn('The horizon stays without its mountains:', error));

  return {
    mesh,
    follow(eye, delta) {
      if (!mesh.visible) return;
      const f = skyFrameRef.current;
      mesh.position.copy(eye);
      hoursOf(f.keyDir, hours.value);
      key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI);
      sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
      sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
      rangeHere.value = Math.min(1, rangeHere.value + delta / FADE_IN);
    },
    dispose() { gone = true; rangeHere.value = 0; rangePicture.value = none; mesh.geometry.dispose(); material.dispose(); for (const t of worn) t.dispose(); },
  };
}
