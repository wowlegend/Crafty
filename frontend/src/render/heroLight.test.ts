// Who turns to light as the player becomes a beast: they and what they wear, and nobody beside them.
import { Color, type Material } from 'three';
import { afterEach, expect, it } from 'vitest';
import { changing } from '../game/beastMorph.ts';
import { lightHero } from './heroLight.ts';

const body = () => ({ userData: { rim: { uFlash: { value: 0 }, uRimOwn: { value: 0 }, uRimStrength: { value: 0 }, uRimPower: { value: 3 }, uRimColor: { value: new Color('#102030') } } } }) as unknown as Material;
const look = (m: Material) => JSON.stringify(m.userData.rim);
afterEach(() => { changing.light = 0; });

it('a friend stays as they are while the player turns to light', () => {
  const [friend, own] = [body(), body()];
  lightHero(friend); lightHero(own, true);
  const was = look(friend);
  expect(look(own)).toBe(was);
  changing.light = 1;
  lightHero(friend); lightHero(own, true);
  expect(look(friend)).toBe(was);
  expect(look(own)).not.toBe(was);
});
