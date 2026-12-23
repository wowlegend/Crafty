// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';

/**
 * THE SUN'S SHADOW MAP LIES STILL OVER THE WORLD (render/shadowAim.js), and lies on the ground the player stands on.
 *
 * The real Atmosphere, stepped frame by frame at each tier's own map (GameScene's extent and size), the store's
 * position moved as systems/PositionTracker.jsx moves it (whole metres, five times a second), a mob loaded so the map is
 * redrawn as often as it ever is. At each redraw the shadow's matrix is made by three's own code, as its shadow pass does.
 */
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('../../tests/gates/_r3f.jsx');
const { Atmosphere } = await import('./Atmosphere.jsx');
const { TIERS } = await import('./quality.js');
const { skyFrameRef } = await import('./mood.js');
const { useGameStore } = await import('../store/useGameStore.jsx');
const { GAME_UNITS_PER_SECOND } = await import('../game/dayNight.js');
const { ecs } = await import('../ecs/world');
const { CASCADE_SPLITS, setSunCascadeFactory } = await import('./sunCascades.js');
const { makeSunCascades } = await import('./sunCascadesNode.js');

const DT = 1 / 60;
const configOf = (tier) => {
  const { renderDistance, shadowMapSize } = TIERS[tier];
  const extent = (renderDistance + 0.5) * 16;
  return {
    mapSize: [shadowMapSize, shadowMapSize], extent,
    camera: { left: -extent, right: extent, top: extent, bottom: -extent, near: 0.1, far: 400 },
  };
};

let r = null, mob = null, wall = null;
afterEach(async () => {
  if (r) await r.unmount();
  setSunCascadeFactory(null);
  if (mob) ecs.remove(mob);
  wall?.mockRestore();
  r = mob = wall = null;
});

/**
 * Mount the sun at `tier` and `gameTime`, the player at `at(seconds)`. `frames(n)` steps n frames and returns the matrix
 * the world is shadowed by after each redraw, with the second it happened at. `cascades: true` draws
 * them as the WebGPU renderer does, and reads the farthest.
 */
async function sunAt(tier, gameTime, at, { cascades = false } = {}) {
  let clock = 1000;
  wall = vi.spyOn(performance, 'now').mockImplementation(() => clock);
  useGameStore.setState({ gameTime, isDay: true, dangerLevel: 0, weatherMoodBoost: 0, playerPosition: at(0) });
  mob = ecs.add({ id: 'm', isMob: true, type: 'zombie', position: { x: 0, y: 50, z: 0 } });
  if (cascades) setSunCascadeFactory(makeSunCascades);
  const config = configOf(tier);
  r = await mountR3F(<Atmosphere shadowConfig={config} cascadeSplits={cascades ? CASCADE_SPLITS[tier] : null} />);
  const { scene, camera } = r.three();
  let sun = null;
  scene.traverse((o) => { if (o.isDirectionalLight) sun = o; });
  let drawnFrom = sun;
  const node = sun.shadow.shadowNode;
  if (cascades) {
    camera.position.set(at(0).x, at(0).y, at(0).z);
    camera.updateMatrixWorld();
    // What three does when it compiles the first lit material: the node makes its lights, which draw the shadow.
    node._init({ camera, renderer: { coordinateSystem: THREE.WebGPUCoordinateSystem, reversedDepthBuffer: false } });
    drawnFrom = node.lights.at(-1);
    drawnFrom.shadow.needsUpdate = false;
  }
  let seconds = 0, second = 0;
  return {
    sun,
    async frames(n) {
      const drawn = [];
      for (let i = 0; i < n; i++) {
        seconds += DT;
        clock += DT * 1000;
        if (Math.floor(seconds * 5) !== Math.floor((seconds - DT) * 5)) {
          const p = at(seconds);
          useGameStore.setState({ playerPosition: { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) } });
        }
        if (Math.floor(seconds) !== second) { second = Math.floor(seconds); useGameStore.setState((s) => ({ gameTime: s.gameTime + GAME_UNITS_PER_SECOND })); }
        await r.step(1, DT);
        scene.updateMatrixWorld();
        if (cascades) node.updateBefore();
        const { shadow } = drawnFrom;
        if (!shadow.needsUpdate) continue;
        shadow.updateMatrices(drawnFrom);
        shadow.needsUpdate = false;
        drawn.push({ seconds, matrix: shadow.matrix.clone() });
      }
      return drawn;
    },
    /** Where a world point falls on the map: 0 to 1 across, up and deep; outside it the world reads as lit. */
    onMap: (matrix, p) => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(matrix),
    /** The same, in texels. */
    texel: (matrix, p) => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(matrix).multiplyScalar(config.mapSize[0]),
  };
}

/** How far the grid slid under a world point between two redraws, in texels: 0 is none, 0.5 the worst. */
const slid = (a, b) => {
  const part = (d) => Math.abs(d - Math.round(d));
  return Math.max(part(b.x - a.x), part(b.y - a.y));
};

const MORNING = 200, FAR = { x: 412, y: 53, z: -287 };
const WALKS = {
  'standing still': () => FAR,
  'walking': (t) => ({ x: FAR.x + 3.7 * t, y: FAR.y + 0.4 * t, z: FAR.z + 2.9 * t }),
};
const CASES = Object.keys(TIERS).flatMap((tier) => Object.keys(WALKS).map((how) => ({ tier, how })));

describe('the shadow map over the world', () => {
  it.each(CASES)('$tier, $how: a redraw leaves every shadow edge on the texels it had, but for a few turns of the sun a second, each a fraction of a texel', async ({ tier, how }) => {
    const at = WALKS[how];
    const sun = await sunAt(tier, MORNING, at);
    const drawn = await sun.frames(240);
    expect(drawn.length, 'SETUP: the map was not redrawn as a mob makes it').toBeGreaterThan(80);
    const slides = [];
    for (let i = 1; i < drawn.length; i++) {
      // The ground at the player's feet and a block three metres off, where an edge that moves is seen.
      const p = at(drawn[i].seconds);
      const seen = [p, { x: p.x + 2, y: p.y + 1, z: p.z - 2 }].map((q) => slid(sun.texel(drawn[i - 1].matrix, q), sun.texel(drawn[i].matrix, q)));
      slides.push(Math.max(...seen));
    }
    const moved = slides.filter((s) => s > 0.001);
    expect(moved.length, `the edges moved on ${moved.length} of ${slides.length} redraws in 4 s, by up to ${Math.max(...slides).toFixed(2)} texels`).toBeLessThanOrEqual(16);
    // Small turns, and more of them: a shade that creeps inside its own soft edge, where two big ones a second were seen as steps.
    expect(Math.max(...slides), 'texels an edge by the player moved at a turn').toBeLessThan(0.25);
    expect(moved.length, 'the sun stood still, so its shadows never turn').toBeGreaterThan(0);
    // A turn is about the player: the grid keeps its place at their feet, so an edge moves with the sun and no more.
    const texelMetres = configOf(tier).extent * 2 / TIERS[tier].shadowMapSize;
    expect(Math.max(...slides) * texelMetres, 'metres an edge by the player moved at a turn').toBeLessThan(0.07);
  });

  it('the WebGPU cascades too: the farthest, whose texels are the widest, turns in steps and not at every redraw', async () => {
    const sun = await sunAt('high', MORNING, () => FAR, { cascades: true });
    const drawn = await sun.frames(240); // four seconds: the farthest is drawn ten times in each (shadowSchedule.js cascadesDue)
    expect(drawn.length, 'SETUP: the cascades were not redrawn as a mob makes them').toBeGreaterThan(30);
    const moved = drawn.slice(1).filter((d, i) => slid(sun.texel(drawn[i].matrix, FAR), sun.texel(d.matrix, FAR)) > 0.001);
    expect(moved.length, `the edges moved on ${moved.length} of ${drawn.length} redraws`).toBeLessThanOrEqual(16);
    expect(moved.length, 'the sun stood still, so its shadows never turn').toBeGreaterThan(0);
  });

  it("the player's own ground is well inside the map at every tier, at a low sun and a high one, on low ground and on a hill", async () => {
    // It used to be centred at y 0 under ground 28 to 90 m up: at a low sun the ground at the player's feet fell off the low
    // tier's 40 m, which is every phone's.
    let checked = 0;
    for (const tier of Object.keys(TIERS)) {
      for (const gameTime of [20, MORNING, 550]) {
        for (const y of [29, 64, 90]) {
          const player = { x: 137, y, z: -62 };
          const sun = await sunAt(tier, gameTime, () => player);
          const [{ matrix }] = await sun.frames(1);
          for (const dx of [-3, 0, 3]) {
            const p = sun.onMap(matrix, { x: player.x + dx, y: y - 1, z: player.z });
            for (const across of [p.x, p.y]) {
              expect(Math.abs(across - 0.5), `${tier}, clock ${gameTime}, ground ${y} m`).toBeLessThan(0.375); // a quarter of the half to spare
            }
            expect(Math.abs(p.z - 0.5), `${tier}, clock ${gameTime}, ground ${y} m: depth`).toBeLessThan(0.5);
            checked += 1;
          }
          await r.unmount();
          r = null;
          ecs.remove(mob);
          mob = null;
        }
      }
    }
    expect(checked).toBe(3 * 3 * 3 * 3);
  });

  it('the light shines along the sky frame\'s own direction every frame, wherever the player walks', async () => {
    const sun = await sunAt('low', MORNING, WALKS.walking);
    const dir = new THREE.Vector3(), want = new THREE.Vector3();
    for (let i = 0; i < 60; i++) {
      await sun.frames(1);
      dir.copy(sun.sun.position).sub(sun.sun.target.position).normalize();
      want.fromArray(skyFrameRef.current.keyDir).normalize();
      expect(dir.distanceTo(want), `frame ${i}`).toBeLessThan(1e-9);
    }
  });
});
