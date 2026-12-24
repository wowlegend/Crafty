// The great range on the horizon: mountains three to nine kilometres off, past the farthest land the game draws. They were
// raised and worn down by rain beforehand, and painted once, all the way round, as they stand from the middle of the world
// (scripts/art/bake-range.py): one picture holds their colour and how clear the air before them is, the other how much sun
// reaches each spot at four hours of its day, shadows of ridge on ridge and all. So a frame reads two pictures a point, and
// the light still walks over them from morning to evening. WebGPU path only.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { dot, max, normalize, positionLocal, smoothstep, texture, uniform, uv, varying, vec2, vec4 } from 'three/tsl';
import { fromAfarNode } from '../render/heightFogNode.ts';
import { skyFrameRef } from '../render/mood.ts';
import { packPhoto } from '../render/packPictures.ts';
import { SMALL } from '../render/sward/swardShaders.ts';
import { shown } from '../utils/turns.ts';

/** The band the pictures cover, degrees over the horizon; the shares of the light's half day they were lit at, and the sun's bearing at its noon. */
const LOW = -1, HIGH = 21.5, KEYS = [0.07, 0.35, 0.65, 0.93] as const, NOON = Math.atan2(-55, -52);
/** Past the last of the land (FAR_REACH) and inside what the camera sees. */
const AWAY = 2930;
/** How high the range stands round the horizon from north by east, hundredths of the band: what lies over it is sky, and is not drawn. */
const TOPS = [
  42, 42, 41, 39, 37, 45, 69, 77, 84, 88, 88, 87, 81, 81, 75, 65, 52, 50, 49, 42, 44, 44, 41, 38, 39, 42, 42, 37, 32, 30, 27, 27,
  26, 24, 22, 22, 22, 19, 20, 24, 27, 29, 30, 30, 23, 25, 25, 24, 23, 23, 17, 15, 25, 27, 27, 29, 31, 31, 30, 30, 30, 30, 42, 48,
  54, 54, 53, 51, 52, 60, 66, 82, 90, 90, 88, 85, 85, 80, 74, 74, 62, 57, 51, 46, 40, 35, 33, 30, 27, 24, 19, 24, 28, 28, 27, 26,
  25, 25, 23, 20, 24, 30, 35, 37, 37, 29, 29, 28, 24, 22, 24, 25, 25, 24, 24, 24, 23, 26, 42, 42, 42, 47, 51, 51, 51, 45, 43, 41,
] as const;
const ROWS = 5, FADE_IN = 2.5;

function band() {
  const n = TOPS.length, place: number[] = [], at: number[] = [], index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const round = (i / n) * Math.PI * 2;
    for (let j = 0; j <= ROWS; j++) {
      const v = (j / ROWS) * (TOPS[i % n]! / 100), up = THREE.MathUtils.degToRad(LOW + (HIGH - LOW) * v);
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
async function picture(name: string) {
  const plain = await loader.loadAsync(`/range/${name}${SMALL ? '.small' : ''}.avif`) as unknown as THREE.Texture<ImageBitmap>;
  Object.assign(plain, { name: `range ${name}`, flipY: false, wrapS: THREE.RepeatWrapping, anisotropy: 2 });
  return packPhoto(plain);
}

export interface FarRange { mesh: THREE.Mesh<THREE.BufferGeometry, MeshBasicNodeMaterial>; follow(eye: THREE.Vector3, delta: number): void; dispose(): void }
export function createFarRange(): FarRange {
  const hours = uniform(new THREE.Vector4()), key = uniform(new THREE.Color()), sky = uniform(new THREE.Color()), here = uniform(0);
  const blank = new THREE.Texture(), painted = texture(blank, uv()), lit = texture(blank, uv());
  // A ridge's edge is half sky, which would read as thick air and draw a pale line along it: the air is read a little lower.
  const within = painted.sample(uv().add(vec2(0, 4 / 512)));
  // Both pictures hold square roots, so that eight bits do for the dark gullies too.
  const albedo = painted.rgb.mul(painted.rgb), sun = dot(lit.mul(lit), hours);
  const dir = normalize(varying(positionLocal)), low = smoothstep(0.075, -0.004, dir.y);
  const seen = fromAfarNode(albedo.mul(key.mul(sun).add(sky)), dir, max(painted.a, max(within.a, 0.35)), low);
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  material.colorNode = vec4(seen.rgb, seen.a.mul(smoothstep(0.03, 0.33, painted.a)).mul(here));
  material.name = 'far range';
  const mesh = new THREE.Mesh(band(), material);
  Object.assign(mesh, { name: 'far-range', renderOrder: -1, frustumCulled: false, visible: false });

  let worn: THREE.Texture[] = [], gone = false;
  shown().then(() => Promise.all([picture('paint'), picture('light')])).then((came) => { // the first picture of the world waits for nothing it can do without
    if (gone) { for (const t of came) t.dispose(); return; }
    worn = came;
    painted.value = came[0]; lit.value = came[1];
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
      here.value = Math.min(1, here.value + delta / FADE_IN);
    },
    dispose() { gone = true; mesh.geometry.dispose(); material.dispose(); for (const t of worn) t.dispose(); },
  };
}
