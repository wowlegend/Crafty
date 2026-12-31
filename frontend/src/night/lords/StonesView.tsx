// StonesView.tsx: the ring about the Hearth's fire that tells the story of this world: a stone for each lord that fell here, its signs cut into it and
// still warm (scripts/art/forge/arms/lord_stone.py). The newest comes up out of the ground on the morning after.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { playNow } from '../../game/clock.ts';
import { heldParts } from '../../render/heldLook.ts';
import stoneUrl from '../../render/models/lord-stone.glb?url';
import { useHeldModel } from '../../render/playerRender.tsx';
import { useGameStore } from '../../store/useGameStore.jsx';
import { HEARTH_Y } from '../../world/homeAnchor.ts';
import { glowOf, signPicture } from './looks.ts';
import { SIGNS } from './signs.ts';
import { book, moment } from './run.ts';
import { stonePlace } from './stones.ts';
import { MOST_MARKS, type Mark, type Nature } from './rules.ts';

const FOOT_Y = HEARTH_Y + 1, WAITS_MS = 3000, RISES_MS = 2600;
const NONE = new THREE.BufferGeometry();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _in = new THREE.Matrix4();
/** Where the `i`th stands, `up` of the way out of the ground. */
function stand(mark: Mark, i: number, up: number, out: THREE.Matrix4) {
  const { x, z, turn } = stonePlace(i), tall = mark.beat ? 1.28 : 1;
  _q.setFromEuler(_e.set(-0.06 - 0.03 * Math.sin(i * 7.1), turn + 0.12 * Math.sin(i * 3.3), 0.07 * Math.sin(i * 5.7), 'YXZ'));
  return out.compose(_p.set(x, FOOT_Y - 0.04 - (1 - up) * 1.1, z), _q, _s.set(1.12 + 0.08 * Math.sin(i * 2.2), tall * 1.08, 1.1));
}

/** Lays the stones, and each frame again until the newest has come up whole, however few frames a phone that was put away left it. */
function useRise(lay: () => void) {
  const whole = useRef<number | null>(null);
  useLayoutEffect(lay);
  useFrame(() => {
    if (whole.current === moment.endAt) return;
    lay();
    if (playNow() - moment.endAt >= WAITS_MS + RISES_MS) whole.current = moment.endAt;
  });
}

function Signs({ nature, marks, place }: { nature: Nature; marks: readonly Mark[]; place: (i: number) => number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const at = useMemo(() => marks.flatMap((m, i) => { const k = m.natures.indexOf(nature); return k < 0 ? [] : [{ i, k, of: m.natures.length }]; }), [marks, nature]);
  const material = useMemo(() => { const m = glowOf(signPicture(nature), SIGNS[nature].colour, 1.7); m.side = THREE.FrontSide; return m; }, [nature]);
  useEffect(() => () => material.dispose(), [material]);
  const lay = () => {
    const mesh = ref.current;
    if (!mesh) return;
    at.forEach(({ i, k, of }, n) => {
      const size = of > 1 ? 0.27 : 0.4, y = 0.43 + (of > 1 ? ((of - 1) / 2 - k) * 0.2 : 0);
      stand(marks[i], i, place(i), _m);
      mesh.setMatrixAt(n, _m.multiply(_in.makeScale(size, size, 1).setPosition(0, y, 0.112)));
    });
    mesh.count = at.length;
    mesh.instanceMatrix.needsUpdate = true;
  };
  useRise(lay);
  return at.length ? <instancedMesh ref={ref} args={[undefined, undefined, MOST_MARKS]} material={material} frustumCulled={false} renderOrder={3}><planeGeometry args={[1, 1]} /></instancedMesh> : null;
}

export function Stones() {
  const lords = useGameStore((s) => s.lords), marks = useMemo(() => book({ lords }).marks, [lords]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const model = useHeldModel(marks.length ? stoneUrl : '')?.gltf, cut = useMemo(() => (model ? heldParts(model).parts[0] : null), [model]);
  useEffect(() => () => cut?.material.dispose(), [cut]);
  // The newest of all comes up as its lord has fallen: three seconds after, when the player may look.
  const place = (i: number) => {
    if (i !== marks.length - 1 || moment.end !== 'won') return 1;
    const k = Math.min(1, Math.max(0, (playNow() - moment.endAt - WAITS_MS) / RISES_MS));
    return 1 - (1 - k) ** 3;
  };
  const lay = () => {
    const mesh = ref.current;
    if (!mesh) return;
    marks.forEach((m, i) => mesh.setMatrixAt(i, stand(m, i, place(i), _m)));
    mesh.count = marks.length;
    mesh.instanceMatrix.needsUpdate = true;
  };
  useRise(lay);
  const natures = useMemo(() => [...new Set(marks.flatMap((m) => m.natures))], [marks]);
  if (!marks.length) return null;
  return (
    <>
      <instancedMesh ref={ref} name="lord-stones" args={[undefined, undefined, MOST_MARKS]} geometry={cut?.geometry ?? NONE} material={cut?.material} visible={!!cut} castShadow receiveShadow frustumCulled={false} />
      {natures.map((n) => <Signs key={n} nature={n} marks={marks} place={place} />)}
    </>
  );
}
