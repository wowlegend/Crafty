// @vitest-environment jsdom
// The chevrons at the screen's edge (ui/WindupChevrons.tsx): one for each blow on its way that the player does not see, from the
// real mobs and a real camera, on the HUD's own clock. Which blows are unseen is src/game/windupChevrons.test.js.
import { it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { Profiler } from 'react';
import * as THREE from 'three';
import WindupChevrons from '../../src/ui/WindupChevrons.tsx';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { ecs } from '../../src/ecs/world.ts';
import { worldNow } from '../../src/game/worldClock.ts';
import { chevronPlacement, touchBottomInsetPx } from '../../src/game/windupChevrons.ts';
import { claimHudTick, emitHudTick } from '../../src/ui/hudTicker.ts';

let release, camera, id = 0;
const added = [];
const windsUp = (x, y, z, dueMs = 2000) => {
  const mob = ecs.add({ isMob: true, id: `mob-${id++}`, type: 'zombie', position: new THREE.Vector3(x, y, z), health: 50, windupUntil: worldNow() + dueMs, staggerUntil: 0 });
  added.push(mob);
  return mob;
};
const tick = () => act(() => emitHudTick(0));
const shown = () => [...document.querySelectorAll('[data-testid="windup-chevron"][data-on="1"]')];
const whose = () => shown().map((el) => el.dataset.mob);

beforeEach(() => {
  release = claimHudTick();
  camera = new THREE.PerspectiveCamera(75, 1024 / 768, 0.1, 500);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, 60, 0); // it looks along -z: what is at z > 0 is behind
  camera.updateMatrixWorld();
  useGameStore.setState({ gameCamera: camera });
});
afterEach(() => { cleanup(); release(); vi.restoreAllMocks(); delete navigator.maxTouchPoints; for (const mob of added.splice(0)) ecs.remove(mob); useGameStore.setState({ gameCamera: null }); });

it('the one behind has a chevron, at the bottom edge and pointing down; those in view, off to the side and low too, have none', () => {
  const behind = windsUp(0, 60, 4);
  for (const seen of [[0, 60, -4], [2, 60, -4], [0, 58.4, -6]]) windsUp(...seen);
  render(<WindupChevrons />);
  tick();
  expect(whose()).toEqual([behind.id]);
  expect(shown()[0].style.transform).toContain(`translate(${Math.round(window.innerWidth / 2)}px, ${Math.round(window.innerHeight - 140)}px) translate(-50%, -50%) rotate(180deg)`);
});

it('it turns with the camera', () => {
  const north = windsUp(0, 60, -4);
  windsUp(0, 60, 4);
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  render(<WindupChevrons />);
  tick();
  expect(whose()).toEqual([north.id]);
});

it('it brightens as the blow nears, and goes as the mob is staggered or its time is over', () => {
  const mob = windsUp(0, 60, 4);
  render(<WindupChevrons />);
  tick();
  const far = Number(shown()[0].style.opacity);
  mob.windupUntil = worldNow() + 190;
  tick();
  const near = Number(shown()[0].style.opacity);
  expect([far > 0.5, near > far, near <= 1], `${far}, then ${near}`).toEqual([true, true, true]);
  mob.staggerUntil = worldNow() + 500;
  tick();
  expect(whose()).toEqual([]);
  mob.staggerUntil = 0;
  tick();
  expect(whose()).toEqual([mob.id]);
  mob.windupUntil = worldNow() - 1;
  tick();
  expect(whose()).toEqual([]);
});

it('at any size of screen, whatever the angle, it stays clear of the crosshair and whole on the screen', () => {
  const wrong = [];
  for (const w of [320, 390, 900, 1400]) for (let h = 300; h <= 1400; h += 7) for (let deg = -180; deg < 180; deg += 3) {
    const { left, top } = chevronPlacement((deg * Math.PI) / 180, w, h, touchBottomInsetPx(h));
    const clear = Math.max(Math.abs(left - w / 2), Math.abs(top - h / 2)) >= 59.5;
    if (!clear || left < 15 || left > w - 15 || top < 15 || top > h - 15) wrong.push([w, h, deg, left, top]);
  }
  expect(wrong).toEqual([]);
});

it('costs nothing while nothing changes: no render, no write, and the frame is measured once until the window changes', () => {
  let measured = 0, renders = 0;
  for (const side of ['clientWidth', 'clientHeight']) vi.spyOn(Element.prototype, side, 'get').mockImplementation(() => { measured += 1; return 0; });
  windsUp(0, 60, -4);
  const { container } = render(<Profiler id="chevrons" onRender={() => { renders += 1; }}><WindupChevrons /></Profiler>);
  measured = 0;
  for (let i = 0; i < 10; i++) tick();
  expect(measured, 'with none to place').toBe(0);
  const mob = windsUp(0, 60, 4);
  const written = new MutationObserver(() => {});
  written.observe(container, { attributes: true, subtree: true, childList: true });
  tick();
  const once = measured;
  mob.position.set(4, 60, 0.5);
  tick();
  expect([once > 0, written.takeRecords().length > 0]).toEqual([true, true]);
  tick();
  tick();
  expect([measured, written.takeRecords().length, renders]).toEqual([once, 0, 1]);
  act(() => { window.dispatchEvent(new Event('resize')); });
  tick();
  expect(measured).toBeGreaterThan(once);
});
