// works.js: what a player does to the world with their hands, looked at while it is half done: a tree cut, a pit dug, a wall
// built, and broken again. Every one of these once looked right before and after, and wrong between.
import { TREE_KINDS, TREE_STRIDE } from '../../../src/world/treeKinds.js';

const COMMON = new Set(['oak', 'birch', 'maple', 'pine', 'willow', 'snowpine']);
/** The standing trees within `m` metres, nearest first. */
function trees(see, m) {
  const p = see.body(), out = [];
  for (const [key, t] of see.eyes().trees) for (let i = 0; i < t.length; i += TREE_STRIDE) {
    const at = { x: t[i], y: t[i + 1], z: t[i + 2], kind: TREE_KINDS[t[i + 3]], key }, d = see.far(at, p);
    if (d < m && COMMON.has(at.kind)) out.push({ ...at, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

export const works = {
  name: 'works', does: 'a tree is cut down, a pit is dug, a wall is built and broken, and each is looked at half done', limit: 200,
  async play(p, see) {
    const { S, body, count } = see, out = {};
    const stands = (t) => trees(see, 40).some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 0.6);

    // ---- a tree ----
    // From the village's edge outwards: the nearest that can be walked up to.
    let tree = null;
    for (const t of trees(see, 160).slice(0, 6)) {
      try { await p.walk(t, { within: 2.1, limit: 60, what: `the ${t.kind}` }); tree = t; break; } catch (e) { p.log(e.message.slice(0, 140)); p.still(); }
    }
    if (!tree) p.fail(`no tree to walk up to: ${trees(see, 160).length} stand within 160 m`);
    const wood = () => count('wood') + count('log'), had = wood();
    await p.face({ x: tree.x, y: tree.y + 2.4, z: tree.z });
    await p.picture('tree whole');
    let chops = 0, cut = false;
    for (; chops < 24 && stands(tree); chops++) {
      if (await p.dig({ x: tree.x, y: tree.y + 1.35, z: tree.z }) && !cut) { cut = true; await p.face({ x: tree.x, y: tree.y + 2.4, z: tree.z }); await p.picture('tree at the first cut'); }
      if (see.foes(8).length) await p.fight({ m: 10 });
    }
    if (stands(tree)) p.fail(`${chops} chops at the ${tree.kind} and it stands as it did`);
    await p.seconds(0.4);
    await p.picture('tree half felled');
    await p.seconds(5);
    await p.face({ x: tree.x, y: tree.y + 2.4, z: tree.z });
    await p.picture('tree felled');
    // Cut through at the height of a chest, nothing of it may hang above: a blow there meets air.
    const hangs = [];
    for (const up of [2.6, 3.5]) if (await p.dig({ x: tree.x, y: tree.y + up, z: tree.z })) hangs.push(`${up} m`);
    if (hangs.length) p.known(`the ${tree.kind} was cut through at 1.35 m, and wood of it still hangs at ${hangs.join(' and ')}`);
    Object.assign(out, { tree: tree.kind, chops, wood: wood() - had });

    // ---- a pit ----
    await p.walk({ x: body().x + 6, z: body().z + 5 }, { within: 1.5, limit: 20, what: 'open ground' }).catch(() => p.still());
    const pit = body(), edits = S().worldBlocks.size;
    let dug = 0;
    for (let i = 0; i < 14; i++) {
      const a = (i % 5) * 1.2 - 2.4;
      if (await p.dig({ x: pit.x + Math.sin(a) * 1.5, y: pit.feet - 0.3 - (i > 7 ? 0.8 : 0), z: pit.z + Math.cos(a) * 1.5 })) dug += 1;
      if (i === 6) await p.picture('pit half dug');
    }
    if (dug < 6 || S().worldBlocks.size <= edits) p.fail(`fourteen blows at the ground and ${dug} of them dug anything`);
    await p.picture('pit dug');
    out.dug = dug;

    // ---- a wall, and its end ----
    const solid = () => new Map([...S().worldBlocks].filter(([, block]) => block > 0));
    let placed = [];
    // On a slope a block goes where its builder stands, and is refused: they step aside and build there.
    for (const [x, z] of [[-5, -4], [-9, 2], [-3, -10]]) {
      await p.walk({ x: pit.x + x, z: pit.z + z }, { within: 1.2, limit: 30, what: 'beside the pit' }).catch(() => p.still());
      const at = body(), base = { x: at.x + 2.6, y: at.feet, z: at.z };
      placed = [];
      for (const [dz, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]]) {
        if (see.foes(8).length) await p.fight({ m: 10 }); // beside one the block's button is the shield's
        const was = solid();
        await p.put({ x: base.x, y: base.y + dy, z: base.z + dz });
        const cell = [...solid().keys()].find((k) => !was.has(k));
        if (cell) placed.push(cell);
        if (placed.length === 3) await p.picture('wall half built');
      }
      if (placed.length > 2) break;
    }
    if (placed.length < 3) p.fail(`six blocks of ${S().selectedBlock} set in a row, and ${placed.length} stand`);
    await p.picture('wall built');
    let broken = 0;
    for (const cell of placed.reverse()) {
      const [x, y, z] = cell.split(/[,_]/).map(Number);
      for (let i = 0; i < 3 && solid().has(cell); i++) await p.dig({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
      if (!solid().has(cell)) broken += 1;
      if (broken === 2) await p.picture('wall half broken');
    }
    if (broken < placed.length - 1) p.fail(`${placed.length} blocks set and ${broken} of them broken again`);
    return { ...out, built: placed.length, broken };
  },
};
