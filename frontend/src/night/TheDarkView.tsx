// TheDarkView.tsx: what watches out of the dark round a fire (theDark.ts), and the dark's own clock. Pairs of eyes stand a few steps inside it, look at whoever looks at
// them, blink, and are gone from where somebody comes near; they all shut while the light drives the dark off.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { surfaceBlockUnderfoot } from '../world/climate.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { light, patch, roll } from '../missions/glows.ts';
import { once } from '../missions/mend/Seal.tsx';
import { DARK_STEPS, theDark } from '../render/theDark.ts';

const EYES = 26, SHY_M = 11;
/** One almond of light and its brother. */
const pair = once(() => mergeGeometries([-1, 1].map((s) => patch(0.55).scale(0.6, 0.36, 1).rotateZ(-0.36 * s).translate(0.95 * s, 0, 0)))!);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
/** `?dark=3`: it stands round the village's fire as though that had been fed three times. For whoever builds on it. */
const asked = Number(new URLSearchParams(globalThis.location?.search ?? '').get('dark') ?? -1);

export function TheDarkView() {
  const eyes = useRef<THREE.InstancedMesh>(null), glow = useMemo(() => light('#CFF4FF', 1), []), at = useMemo(() => Array.from({ length: EYES }, () => ({ round: -1, x: 0, y: 0, z: 0, open: 0 })), []);
  useEffect(() => () => glow.dispose(), [glow]);
  useEffect(() => { if (asked >= 0) theDark.stands({ ...HEARTH_BRAZIER, y: HEARTH_Y }, DARK_STEPS[Math.min(asked, DARK_STEPS.length - 1)]!); }, []);
  useFrame(({ camera }, frameDelta) => {
    const dt = worldDelta(frameDelta), t = worldNow() / 1000, it = eyes.current;
    theDark.step(dt);
    if (!it) return;
    it.visible = theDark.to < Infinity && useGameStore.getState().isAlive !== false;
    if (!it.visible) return;
    for (let i = 0; i < EYES; i++) {
      const e = at[i]!, every = 7 + 6 * roll(i, 1), when = t / every + roll(i, 2), round = Math.floor(when), into = (when - round) * every;
      if (e.round !== round) {
        // Another place each time they open, most of them low; a few stand as high as a house's door, and one or two higher.
        const a = roll(i + round * 31, 3) * Math.PI * 2, r = theDark.reach + 3.5 + 7 * roll(i + round * 31, 4) ** 2, tall = roll(i, 5);
        e.round = round; e.x = theDark.x + Math.sin(a) * r; e.z = theDark.z + Math.cos(a) * r;
        e.y = surfaceBlockUnderfoot(e.x, e.z).groundY + 0.7 + 1.2 * tall + (tall > 0.86 ? 2.4 : 0);
      }
      const near = Math.hypot(e.x - camera.position.x, e.z - camera.position.z), shy = near < SHY_M || theDark.glow > 0 || theDark.reach < theDark.to - 0.5 || Math.hypot(e.x - theDark.x, e.z - theDark.z) < theDark.reach + 2.5;
      const blink = Math.abs(((into * 0.8 + roll(i, 6) * 3) % 2.6) - 0.12) < 0.1 ? 0 : 1, open = into > 1 && into < every - 1.6 && !shy ? blink : 0;
      e.open += (open - e.open) * Math.min(1, dt * (shy ? 14 : 9));
      const size = (0.34 + 0.26 * roll(i, 7) + (roll(i, 5) > 0.86 ? 0.5 : 0)) * (1 + near * 0.012);
      it.setMatrixAt(i, _m.compose(_p.set(e.x, e.y, e.z), camera.quaternion, _s.set(size, size * Math.max(0.001, e.open), size)));
      it.setColorAt(i, _c.set(roll(i, 8) > 0.72 ? '#FFB24A' : '#CFF4FF').multiplyScalar(1.5 * e.open));
    }
    it.instanceMatrix.needsUpdate = true;
    if (it.instanceColor) it.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={eyes} args={[pair(), glow, EYES]} frustumCulled={false} renderOrder={6} name="eyes in the dark" visible={false} />;
}
