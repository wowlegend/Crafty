// What a player sees of a spider: feet that hold the ground while it goes, legs that reach what they stand on, a leap that lands, a back it dies on.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Object3D, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { makeCrawling, stepCrawling } from '../../src/render/crawling.ts';

function crawler(name) {
  const b = readFileSync(resolve('src/render/models', `mob-${name}.glb`)), glb = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true))));
  const nodes = doc.nodes.map((n) => { const o = new Object3D(); o.name = n.name ?? ''; o.position.set(...(n.translation ?? [0, 0, 0])); return o; });
  doc.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const model = new Object3D(), mob = new Object3D();
  for (const n of nodes) if (!n.parent) model.add(n);
  mob.add(model);
  const me = makeCrawling(model), entity = { type: name, isAggro: true, rotation: 0, position: { x: 0, y: 0, z: 0 } }, c = { t: 1000 };
  const floor = (x, z) => (c.slope ?? 0) * z;
  return {
    me, entity, mob, model, c,
    /** Where each foot is drawn, from the bones alone. */
    feet: () => me.body.legs.map((l) => { mob.updateMatrixWorld(true); return new Vector3(0, 0, 0).copy(l.bones[2].userData.tip ??= tipOf(l)).applyMatrix4(l.bones[2].matrixWorld); }),
    go(seconds, v = [0, 0], each = null) {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        c.t += 1000 / 60;
        mob.position.x += v[0] / 60; mob.position.z += v[1] / 60;
        const lift = entity.toss ? Math.max(0, 4 * entity.toss.h * ((c.t - entity.toss.at) / entity.toss.ms) * (1 - (c.t - entity.toss.at) / entity.toss.ms)) : 0;
        mob.position.y = floor(mob.position.x, mob.position.z) + 0.6 + lift; mob.rotation.y = entity.rotation;
        stepCrawling(me, entity, 1 / 60, c.t, c.t, (x, z) => floor(x, z));
        each?.(i);
      }
    },
  };
}
/** The end of a leg in its last bone's own space: that bone has no turn at rest. */
const tipOf = (l) => l.home.clone().sub(l.hip).sub(l.bones[1].position).sub(l.bones[2].position).sub(l.bones[0].parent.position);
const heights = (h) => h.feet().map((f) => f.y - h.c.slope * f.z);

it.each(['spider', 'skitterling'])('a %s asleep lies low with its legs let out round it, and is up in a moment', (name) => {
  const h = crawler(name), belly = () => h.me.body.root.getObjectByName('body').getWorldPosition(new Vector3()).y, wide = () => h.feet().reduce((n, f) => n + Math.hypot(f.x, f.z), 0);
  h.entity.isAggro = false;
  h.go(2);
  const [stood, spread] = [belly(), wide()];
  h.entity.does = 'sleep';
  h.go(3);
  expect(belly()).toBeLessThan(stood * 0.55);
  expect(wide()).toBeGreaterThan(spread * 1.1);
  // One foot or two twitch in its sleep.
  const off = h.feet().map((f) => Math.abs(f.y)).sort((a, b) => b - a);
  expect(off[0]).toBeLessThan(0.08);
  expect(off[3]).toBeLessThan(0.03);
  h.entity.does = null;
  h.go(0.5);
  expect(belly()).toBeGreaterThan(stood * 0.9);
});

for (const name of ['spider', 'skitterling', 'dreadweaver', 'marrowspinner']) {
  it(`${name}: its feet are where it stands, and a foot that is down does not slide`, () => {
    const h = crawler(name);
    h.c.slope = 0.25; h.entity.isAggro = false;
    h.go(0.5);
    heights(h).forEach((y, i) => { if (h.me.body.legs[i].pair) expect(Math.abs(y)).toBeLessThan(0.05); });
    let was = null, held = 0;
    h.go(1.5, [1, 2.2], () => {
      const now = h.feet(), up = h.me.body.legs.map((l) => l.u >= 0 || l.pair === 0); // the front ones feel about
      if (was) now.forEach((f, i) => { if (!up[i] && !was.up[i]) { held++; expect(f.distanceTo(was.now[i])).toBeLessThan(0.02); } });
      was = { now, up };
    });
    expect(held).toBeGreaterThan(90 * h.me.body.legs.length * 0.25);
  });

  it(`${name}: comes down from its leap onto the ground, and bites with its front legs up first`, () => {
    const h = crawler(name), leap = name === 'skitterling' ? 'nip' : 'leap';
    h.c.slope = 0;
    h.go(0.3);
    Object.assign(h.entity, { act: leap, windupUntil: h.c.t + 450 });
    h.go(0.45);
    Object.assign(h.entity, { windupUntil: 0, rushing: true, lastAttackTime: h.c.t, toss: { at: h.c.t, h: 1, ms: 350 } });
    h.go(0.2, [0, 12]);
    expect(Math.min(...h.feet().map((f) => f.y))).toBeGreaterThan(0.3);
    h.go(0.15, [0, 12]);
    h.entity.rushing = false;
    h.go(0.5);
    h.feet().forEach((f, i) => { if (h.me.body.legs[i].pair) expect(f.y).toBeLessThan(0.2); });
    Object.assign(h.entity, { act: 'bite', windupUntil: h.c.t + 340 });
    const front = () => h.feet()[0].y;
    h.go(0.22);
    const up = front();
    h.go(0.13);
    expect(front()).toBeLessThan(up * 0.5);
  });

  it(`${name}: dies on its back with its legs shut, over the ground`, () => {
    const h = crawler(name);
    h.go(0.3);
    Object.assign(h.entity, { dyingUntil: h.c.t + 1600, hitDirection: { x: 0.4, z: -1 } });
    h.go(1.2);
    const root = h.model.getObjectByName('root'), top = new Vector3(0, 1, 0).applyQuaternion(root.quaternion);
    expect(top.y).toBeLessThan(-0.9);
    for (const f of h.feet()) { expect(Number.isFinite(f.x)).toBe(true); expect(f.y).toBeGreaterThan(-0.05); }
  });
}
