import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { fire, gun, loadGun, onBlast, setTargets, stepGun } from './gun.ts';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { ecs } from '../ecs/world.js';
import type { Mob } from '../ecs/entity.ts';
import { seaHere } from '../sea/seaHere.js';

const open = seaHere() as { x: number; z: number };
const at = { x: open.x, y: SEA_LEVEL, z: open.z, yaw: 0, sky: 0 };
loadGun({ hull: () => at, onShip: (p, out) => out.set(at.x + p.x, at.y + p.y, at.z + p.z) });
afterEach(() => { setTargets([], 'test'); vi.unstubAllGlobals(); });

describe('the bow gun', () => {
  it.each([60, 20, 5, 2])('hits what it is aimed at with %i frames a second', (fps) => {
    // A lamp high over the water: nothing behind it would stop a ball that went through.
    const lamp = { x: at.x + 6, y: SEA_LEVEL + 19, z: at.z - 62 };
    setTargets([{ ...lamp, meets: (p) => Math.hypot(p.x - lamp.x, p.y - lamp.y, p.z - lamp.z) < 2.2 }], 'test');
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(at.x, SEA_LEVEL + 8, at.z + 20);
    camera.lookAt(lamp.x, lamp.y, lamp.z);
    camera.updateMatrixWorld();
    const landed: number[] = [], off = onBlast((p) => landed.push(Math.hypot(p.x - lamp.x, p.y - lamp.y, p.z - lamp.z)));
    for (let i = 0; i < 2 * fps; i++) stepGun(1 / fps, camera, true);
    expect(fire()).toBe(true);
    for (let i = 0; i < 4 * fps && !landed.length; i++) stepGun(1 / fps, camera, true);
    off();
    expect(landed).toHaveLength(1);
    expect(landed[0]).toBeLessThan(2.3);
  });

  it('from the air it reaches what lies far down and ahead, where the sight is', () => {
    Object.assign(at, { y: SEA_LEVEL + 120, sky: 1 });
    try {
      const mark = new THREE.Vector3(at.x, SEA_LEVEL, at.z - 130), camera = new THREE.PerspectiveCamera(), dir = mark.clone().sub(new THREE.Vector3(at.x, at.y + 8.2, at.z + 1.6)).normalize();
      camera.position.set(at.x, at.y + 8.2, at.z + 1.6).addScaledVector(dir, -24); camera.lookAt(mark); camera.updateMatrixWorld();
      const landed: number[] = [], off = onBlast((p) => landed.push(Math.hypot(p.x - mark.x, p.z - mark.z)));
      for (let i = 0; i < 120; i++) stepGun(1 / 60, camera, true);
      expect(fire()).toBe(true);
      for (let i = 0; i < 400 && !landed.length; i++) stepGun(1 / 60, camera, true);
      off();
      expect(landed[0]).toBeLessThan(6);
    } finally { Object.assign(at, { y: SEA_LEVEL, sky: 0 }); }
  });

  it('bursts on the giant\'s shell, and no bell or mirror hears of it', () => {
    const camera = new THREE.PerspectiveCamera(), shell = at.z - 40, asked = new Set<number | undefined>();
    camera.position.set(at.x, SEA_LEVEL + 8, at.z + 20);
    camera.lookAt(at.x, SEA_LEVEL, at.z - 90);
    camera.updateMatrixWorld();
    for (let i = 0; i < 120; i++) stepGun(1 / 60, camera, true);
    GameMethods.mission = { struckBySpell: (p, weight) => { asked.add(weight); return p.z < shell && 'wall'; } } as typeof GameMethods.mission;
    const landed: number[] = [], off = onBlast((p) => landed.push(p.z - shell));
    fire();
    for (let i = 0; i < 240 && !landed.length; i++) stepGun(1 / 60, camera, true);
    off();
    delete GameMethods.mission;
    expect(Math.abs(landed[0])).toBeLessThan(2);
    expect([...asked].every((w) => w! < 1)).toBe(true);
  });

  it('flies past a neighbour, whom nothing hurts, and bursts on a monster', () => {
    const over = (body: { isNPC?: boolean; isAlly?: boolean }) => {
      const mark = new THREE.Vector3(at.x, SEA_LEVEL, at.z - 60), camera = new THREE.PerspectiveCamera();
      camera.position.set(at.x, SEA_LEVEL + 8, at.z + 20);
      camera.lookAt(mark);
      camera.updateMatrixWorld();
      for (let i = 0; i < 120; i++) stepGun(1 / 60, camera, true);
      fire();
      const ball = gun.balls.find((b) => b.on)!;
      const way = ball.at.clone().addScaledVector(ball.v, 0.3);
      const e = ecs.add({ isMob: true, type: 'zombie', health: 500, maxHealth: 500, position: way, ...body } as unknown as Mob);
      const landed: number[] = [], off = onBlast((p) => landed.push(Math.hypot(p.x - way.x, p.z - way.z)));
      for (let i = 0; i < 240 && !landed.length; i++) stepGun(1 / 60, camera, true);
      off();
      ecs.remove(e);
      return landed[0] < 3 ? 'burst on it' : 'flew past';
    };
    expect([over({}), over({ isNPC: true }), over({ isAlly: true })]).toEqual(['burst on it', 'flew past', 'flew past']);
  });

  it('is heard where its ball comes down: the sea thrown up, or the ground struck', () => {
    const heard: string[] = [], was = useGameStore.getState().playSpatialSound;
    useGameStore.setState({ playSpatialSound: (name) => { heard.push(name); } });
    const camera = new THREE.PerspectiveCamera(), wall = { x: at.x, y: SEA_LEVEL + 12, z: at.z - 50, meets: (p: { z: number }) => p.z < at.z - 48 };
    for (const [marks, y] of [[[], SEA_LEVEL], [[wall], wall.y]] as const) {
      setTargets(marks, 'test');
      camera.position.set(at.x, SEA_LEVEL + 8, at.z + 20);
      camera.lookAt(at.x, y, at.z - 60);
      camera.updateMatrixWorld();
      for (let i = 0; i < 120; i++) stepGun(1 / 60, camera, true);
      fire();
      for (let i = 0; i < 240; i++) stepGun(1 / 60, camera, true);
    }
    useGameStore.setState({ playSpatialSound: was });
    expect(heard).toEqual(['splash', 'slam']);
  });

  it('on touch what was picked out stays picked out while the thumb comes off to fire and she turns; a mouse has no need of it', () => {
    const her = { x: at.x, y: SEA_LEVEL + 3, z: at.z - 60, meets: () => false };
    const wide = (touch: boolean) => {
      vi.stubGlobal('navigator', { maxTouchPoints: touch ? 5 : 0 });
      vi.stubGlobal('window', { PointerEvent: function () {}, matchMedia: () => ({ matches: false }) });
      setTargets([], 'test');
      const camera = new THREE.PerspectiveCamera(), look = (turned: number) => {
        camera.position.set(at.x, SEA_LEVEL + 11.8, at.z + 20);
        camera.lookAt(her.x, her.y, her.z);
        camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), turned);
        camera.updateMatrixWorld();
        stepGun(1 / 60, camera, true);
        return gun.mark.distanceTo(new THREE.Vector3(her.x, her.y, her.z)) < 0.01;
      };
      look(0);
      setTargets([her], 'test');
      return { cold: look(0.2), on: look(0), turned: look(0.2), gone: look(0.4), back: look(0.2) };
    };
    expect(wide(true)).toEqual({ cold: false, on: true, turned: true, gone: false, back: false });
    expect(wide(false)).toEqual({ cold: false, on: true, turned: false, gone: false, back: false });
  });
});
