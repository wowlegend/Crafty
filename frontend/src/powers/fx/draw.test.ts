import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { useGameStore } from '../../store/useGameStore.jsx';
import { mayLight } from '../../game/flashes.ts';
import { mobEntity } from '../../game/mobTypes.ts';
import { worldNow } from '../../game/worldClock.ts';
import { fightLook } from '../../fight/fightView.ts';
import { build } from '../build.ts';
import { clearStage, flights, glows, pictures, show, type Flight } from '../stage.ts';
import { touch, type World } from '../states.ts';
import { makeFx } from './draw.ts';
import type { Looks } from './looks.ts';

afterEach(() => { clearStage(); vi.useRealTimers(); });

/** The renderers' materials, as far as the drawing writes to them. */
const plain = () => Object.assign(new THREE.MeshBasicMaterial(), { uTime: { value: 0 } });
const looks = { motes: plain, flames: plain, rings: plain, beams: plain, star: plain } as unknown as Looks;

it('a ball of fire in the air while the clock stands grows no brighter, however long the menu is up', () => {
  vi.useFakeTimers();
  const fx = makeFx(looks), eye = new THREE.PerspectiveCamera(), motes = (fx.group.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
  const drawn = (dt: number, frames: number) => { for (let i = 0; i < frames; i++) { fx.step(eye, dt, []); fx.send(); } return motes.instanceCount; };
  flights.push({ kind: 'ball', el: 'fire', x: 0, y: 2, z: -5, vx: 0, vy: 0, vz: -30, born: 0, life: 1e9, r: 0.5, hit: new Set(), worth: 1, by: 'player', size: 1 });
  const flying = drawn(0.016, 5);
  expect(flying).toBeGreaterThan(5);
  expect(drawn(0, 300)).toBe(flying);
  expect(drawn(0.016, 5)).toBeGreaterThan(flying);
  fx.dispose();
});

it('a monster that one spear of ice chilled sheds snow while it is slowed, and none after', () => {
  vi.useFakeTimers();
  const fx = makeFx(looks), eye = new THREE.PerspectiveCamera(), e = mobEntity('zombie', 1, new THREE.Vector3(0, 0.5, -5));
  const flakes = vi.spyOn((fx.group.children[0] as THREE.Mesh).geometry.getAttribute('aPos') as THREE.InstancedBufferAttribute, 'setXYZW');
  const shed = () => { flakes.mockClear(); for (let i = 0; i < 100; i++) { vi.advanceTimersByTime(16); fx.step(eye, 0.016, [e]); fx.send(); } return flakes.mock.calls.length; };
  touch(e, 'frost', { now: worldNow, show() {} } as unknown as World, 'player', 0.6);
  expect(shed()).toBeGreaterThan(0);
  vi.advanceTimersByTime(60000);
  expect(shed()).toBe(0);
  fx.dispose();
});

it('when the last spark of a fight has died the card draws none, and is sent nothing', () => {
  vi.useFakeTimers();
  const fx = makeFx(looks), eye = new THREE.PerspectiveCamera(), geos = fx.group.children.map((m) => (m as THREE.Mesh).geometry as THREE.InstancedBufferGeometry);
  const frames = (n: number) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(16); fx.step(eye, 0.016, []); fx.send(); } };
  const sent = () => { const all = () => geos.flatMap((g) => [...Object.values(g.attributes), g.index!].map((a) => (a as THREE.BufferAttribute).version)), was = all(); frames(1); return all().filter((v, i) => v !== was[i]).length; };
  show('burst', 'fire', { x: 0, y: 1, z: -5 }, 300, 3);
  show('bolt', 'storm', { x: 0, y: 5, z: -5 }, 300, 1, { x: 0, y: 1, z: -5 });
  frames(1);
  const busy = geos[0].instanceCount;
  expect(busy).toBeGreaterThan(50);
  expect(sent()).toBeGreaterThan(0);
  frames(180);
  expect([geos[0].instanceCount, sent()]).toEqual([1, 0]);
  show('burst', 'fire', { x: 0, y: 1, z: -5 }, 300, 3);
  frames(1);
  expect(geos[0].instanceCount, 'and the next fight is seen whole').toBe(busy);
  fx.dispose();
});

it('the light of a bond, which goes round the hero for ever, costs the card no more after a minute than after a second', () => {
  vi.useFakeTimers();
  const was = { ...build }, body = useGameStore.getState().playerRigidBodyRef, out = fightLook.out;
  useGameStore.setState({ playerRigidBodyRef: { current: { translation: () => ({ x: 0, y: 1, z: 0 }) } } as never });
  fightLook.out = 1; build.bonds = ['steel-weave'];
  const fx = makeFx(looks), eye = new THREE.PerspectiveCamera(), motes = (fx.group.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
  const drawn = (frames: number) => { for (let i = 0; i < frames; i++) { vi.advanceTimersByTime(16); fx.step(eye, 0.016, []); fx.send(); } return motes.instanceCount; };
  try {
    expect(drawn(60), 'SETUP: it throws no sparks').toBeGreaterThan(60);
    expect(drawn(1800)).toBeLessThan(300);
    show('burst', 'fire', { x: 0, y: 1, z: -5 }, 300, 3);
    drawn(1);
    drawn(1800);
    expect(drawn(1), 'and after a fight').toBeLessThan(300);
  } finally { fx.dispose(); Object.assign(build, was); fightLook.out = out; useGameStore.setState({ playerRigidBodyRef: body }); }
});

it('a ring on a hillside lies on it, and one in the air or on the flat lies level', () => {
  const was = useGameStore.getState(), hill = (x: number, z: number) => (x > 100 ? 0 : 0.2 * x - 0.1 * z);
  useGameStore.setState({ getMobFloor: hill, getMobGroundLevel: hill } as never);
  const fx = makeFx(looks), eye = new THREE.PerspectiveCamera(), how = ((fx.group.children[2] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).getAttribute('aHow');
  show('ring', 'fire', { x: 5, y: 1, z: 0 }, 500, 5);
  show('ring', 'fire', { x: 5, y: 4, z: 0 }, 500, 5);
  show('ring', 'fire', { x: 200, y: 0, z: 0 }, 500, 5);
  fx.step(eye, 0.016, []);
  // The shaders raise a corner at (x, z) by -(x * y + z * z) of these. The last shown is drawn first.
  const lean = [2, 1, 0].map((i) => [how.getY(i), how.getZ(i)].map((v) => Math.round(v * 100) / 100 + 0));
  expect(lean).toEqual([[-0.2, 0.1], [0, 0], [0, 0]]);
  useGameStore.setState({ getMobFloor: was.getMobFloor, getMobGroundLevel: was.getMobGroundLevel });
  fx.dispose();
});

it('a bolt stands and fades and never flickers, and of a crowd that bursts one after another no more than three a second throw light', () => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(9000);
  mayLight('great', -1e9);
  const fx = makeFx(looks), eye = new THREE.PerspectiveCamera(), tint = ((fx.group.children[3] as THREE.Mesh).geometry).getAttribute('aTint'), lit: number[] = [];
  show('bolt', 'storm', { x: 0, y: 12, z: -6 }, 280, 2.4, { x: 0, y: 0, z: -6 });
  for (let i = 0; i < 16; i++) { fx.step(eye, 0.016, []); lit.push(tint.getW(10)); fx.send(); vi.advanceTimersByTime(16); }
  expect(lit[0]).toBe(1);
  for (let i = 1; i < lit.length; i++) expect(lit[i]).toBeLessThanOrEqual(lit[i - 1]);
  clearStage();
  vi.advanceTimersByTime(2000);
  for (let i = 0; i < 16; i++) { show('burst', 'fire', { x: i % 4, y: 1, z: -5 }, 560, 4); vi.advanceTimersByTime(130); }
  const bright = pictures.filter((p) => p.calm !== 'dark').length;
  expect(pictures).toHaveLength(16);
  expect(bright).toBeGreaterThan(3);
  expect(bright).toBeLessThanOrEqual(7);
  fx.dispose();
});

it('the first spell thrown lights the land before it bursts at arm\'s length, and a stream of them does not blink there', () => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(9000);
  mayLight('great', -1e9);
  const quick = Array.from({ length: 12 }, () => {
    const f = { x: 0, y: 2, z: -1, size: 1, born: 0 } as Flight;
    show('flash', 'fire', { x: 0, y: 2, z: -1 }, 110, 0.32);
    vi.advanceTimersByTime(16);
    glows(f, 16);
    const lit = glows(f, 60) === 1;
    vi.advanceTimersByTime(120);
    show('burst', 'fire', { x: 0, y: 1, z: -3 }, 560, 2);
    vi.advanceTimersByTime(200);
    return lit;
  });
  expect(quick[0]).toBe(true);
  expect(quick.slice(3)).not.toContain(true);
  expect(pictures.filter((p) => p.kind === 'burst' && p.calm !== 'dark').length).toBeGreaterThan(9);
});
