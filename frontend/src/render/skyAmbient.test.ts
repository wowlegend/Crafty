import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { bounceInto } from './skyAmbient.ts';

const noon = () => ({
  hemiSky: new THREE.Color(0.52, 0.72, 1), hemiGround: new THREE.Color(0.4, 0.45, 0.25), hemiIntensity: 0.92,
  keyColor: new THREE.Color(1, 0.88, 0.7), keyIntensity: 3.9, keyDir: [0.3, 0.53, 0.79],
});
const under = (land: THREE.Color, share = 1) => { const f = noon(); bounceInto(f, land, share); return f.hemiGround; };

describe('the land throws its light back up into the shade', () => {
  it('in its own colour: green over grass, gold over sand, and brighter the paler it is', () => {
    const grass = under(new THREE.Color(0.1, 0.22, 0.04)), sand = under(new THREE.Color(0.6, 0.48, 0.3));
    expect(grass.g).toBeGreaterThan(grass.r * 1.2);
    expect(sand.r).toBeGreaterThan(sand.b * 1.4);
    expect(sand.r + sand.g + sand.b).toBeGreaterThan(grass.r + grass.g + grass.b);
  });
  it('and never more than the light that fell on it', () => {
    const f = noon();
    const fell = f.keyIntensity * f.keyDir[1] + f.hemiIntensity;
    bounceInto(f, new THREE.Color(1, 1, 1), 1);
    expect(f.hemiGround.r * f.hemiIntensity).toBeLessThan(fell);
  });
  it('a boss\'s arena keeps its own ground light', () => {
    expect(under(new THREE.Color(0.1, 0.22, 0.04), 0).toArray()).toEqual(noon().hemiGround.toArray());
  });
});
