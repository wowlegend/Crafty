import { describe, expect, it } from 'vitest';
import { DirectionalLight, HemisphereLight, PerspectiveCamera, PointLight, type NodeFrame, type Vector4 } from 'three/webgpu';
import { LAMPS, LampsNode, isLamp } from './lampsNode.ts';
import { shareSkyLight } from './skyLightNode.ts';

const lamp = (x: number, intensity: number, reach = 0) => { const l = new PointLight(0xffffff, intensity, reach); l.position.set(x, 0, 0); l.updateMatrixWorld(); return l; };
const see = (node: LampsNode) => { node.update({ camera: new PerspectiveCamera() } as unknown as NodeFrame); return node.countNode.value as number; };

describe('the lamps in one loop', () => {
  it('counts only those that are lit', () => {
    const node = new LampsNode();
    node.lamps.push(lamp(1, 0), lamp(2, 3, 9), lamp(3, 0));
    expect(see(node)).toBe(1);
    expect(node.lampsNode.array.slice(0, 2).map((v: Vector4) => v.toArray())).toEqual([[2, 0, 0, 9], [3, 3, 3, 2]]);
    node.lamps[1]!.intensity = 0;
    expect(see(node)).toBe(0);
  });

  it('keeps those that reach nearest when more are lit than it holds', () => {
    const node = new LampsNode();
    for (let i = 40; i > 0; i--) node.lamps.push(lamp(i, 1, i === 40 ? 39 : 0));
    expect(see(node)).toBe(LAMPS);
    const kept = Array.from({ length: LAMPS }, (_, i) => node.lampsNode.array[i * 2].x as number);
    expect(kept.sort((a, b) => a - b)).toEqual([...Array.from({ length: LAMPS - 1 }, (_, i) => i + 1), 40]);
  });

  it('asks for no new shader when a lamp comes, and leaves the sun and the sky as they were', () => {
    const lighting = { createNode: null as never as (l?: object[]) => { setLights(l: object[]): void; customCacheKey(): number; getBuiltinLights(): object[]; hasLights: boolean } };
    shareSkyLight({ lighting });
    const sun = new DirectionalLight(), sky = new HemisphereLight(), scene = lighting.createNode([sun, sky, lamp(0, 0)]), key = scene.customCacheKey();
    expect(scene.getBuiltinLights()).toEqual([sun, sky]);
    scene.setLights([sun, sky, lamp(0, 1), lamp(2, 1), lamp(3, 1)]);
    expect(scene.customCacheKey()).toBe(key);
    scene.setLights([sky, lamp(0, 1)]);
    expect(scene.customCacheKey()).not.toBe(key);
  });

  it('leaves a light that casts to three', () => {
    const l = lamp(0, 1);
    l.castShadow = true;
    expect([isLamp(l), isLamp(lamp(0, 1)), isLamp(new DirectionalLight())]).toEqual([false, true, false]);
  });
});
