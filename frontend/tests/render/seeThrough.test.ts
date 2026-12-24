import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { lookPast, sightline } from '../../src/render/seeThrough.ts';

describe('a great body opens round the hero it hides', () => {
  it('knows where the hero is from the lens', () => {
    const c = new PerspectiveCamera(); c.position.set(0, 0, 5); c.updateMatrixWorld();
    lookPast(c, 0, 1, 0, 1);
    expect(sightline.value.toArray()).toEqual([0, 1, -5, 1]);
  });
});
