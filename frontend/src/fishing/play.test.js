// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PerspectiveCamera } from 'three';

vi.mock('../world/loadedChunks.js', () => ({ loadedChunkSet: () => ({ has: () => true }), chunkOf: (v) => Math.floor(v / 16) }));
vi.mock('../world/climate.js', async (real) => ({ ...(await real()), surfaceBlockAt: () => ({ isWater: true, surfaceY: 20 }) }));
vi.mock('./scene.jsx', () => ({ FishingAir: () => null, FishingView: () => null }));
vi.mock('../audio/SoundManager.jsx', () => ({ registerVoices: () => {} }));

const { installFishing } = await import('./fishing.js');
const { GameMethods } = await import('../GameMethods');
const { useGameStore } = await import('../store/useGameStore');
const { deeds } = await import('../game/playerDeeds.js');
const { setActive } = await import('../input/inputState.js');
const { fishPose } = await import('./fishPose.js');
const { form } = await import('../powers/form.ts');
const { FISH_BY_ID, TIDEWYRM } = await import('./fish.js');
const { actNear, talkToNearest } = await import('../input/talk.ts');
const { WEATHER } = await import('../game/weather.ts');
const { skyWeather } = await import('../render/skyWeather.ts');
const { SEA_LEVEL } = await import('../world/oceanProfile.js');

const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyG' }));
const state = () => useGameStore.getState();

describe('fishing by the key and the button, as the game drives it', () => {
  let cam;
  beforeEach(() => {
    cam = new PerspectiveCamera();
    cam.position.set(500, SEA_LEVEL + 3, 500);
    cam.rotation.x = -0.3;
    cam.updateMatrixWorld();
    deeds.grounded = true;
    useGameStore.setState({ gameCamera: cam, isAlive: true, fishBook: {}, coins: 0, fishCard: null, hearthLit: true, hearthFlame: 1 });
    setActive(true);
    installFishing();
  });
  afterEach(() => { if (GameMethods.fishing.out()) { cam.position.x += 50; GameMethods.fishing.step(0.1); } setActive(false); });

  /** Cast, strike at the bite, then hold and let go by `down` and `up` as the fish asks. `each` runs every frame. */
  function play({ down, up, id = 'thunderfin', each = () => {} }) {
    expect(GameMethods.fishing.use()).toBe(true);
    fishPose.cast.prey = { id, rarity: 'rare', cm: 60, coins: 40, fish: FISH_BY_ID[id] };
    let holding = false;
    for (let i = 0; i < 60 * 90 && GameMethods.fishing.out(); i++) {
      const c = fishPose.cast;
      each(c);
      const want = c.phase === 'bite' || (c.phase === 'fight' && !c.running && c.tension < 0.6);
      if (want !== holding) { holding = want; (want ? down : up)(); }
      GameMethods.fishing.step(1 / 60);
    }
    if (holding) up();
  }
  const byKey = { down: () => { key('keydown'); GameMethods.fishing.use(); }, up: () => key('keyup') };
  const byButton = { down: () => GameMethods.fishing.press(), up: () => GameMethods.fishing.release() };

  it('G held reels and G let go gives line, as the button does', () => {
    play(byKey);
    expect(state().fishBook.thunderfin?.n).toBe(1);
    play(byButton);
    expect(state().fishBook.thunderfin?.n).toBe(2);
  });
  it('the Thunderfin bites under thunder, and not on a grey or a rainy day', () => {
    const roll = vi.spyOn(Math, 'random'), bites = (kind) => {
      Object.assign(skyWeather, WEATHER[kind]);
      const seen = new Set();
      for (let i = 0; i < 400; i++) {
        roll.mockReturnValue(i / 400);
        GameMethods.fishing.use();
        seen.add(fishPose.cast.prey.id);
        cam.position.x += 50; GameMethods.fishing.step(0.1); cam.position.x -= 50; // walked away from
      }
      return seen.has('thunderfin');
    };
    expect(['overcast', 'rain', 'storm'].map(bites)).toEqual([false, false, true]);
    roll.mockRestore();
  });
  it('beside the ship or on a shore she can be called from, a look down at the water fishes and a look up is hers', () => {
    const use = vi.fn(() => true);
    const lies = { x: 0, z: -400 };
    GameMethods.ship = { use, steering: () => false, aboard: () => false, fromShip: (p, out) => out.set(p.x - cam.position.x - lies.x, 0, p.z - cam.position.z - lies.z) };
    const look = (pitch) => { cam.rotation.x = pitch; cam.updateMatrixWorld(); GameMethods.fishing.step(0.3); return actNear(state())?.act; };
    for (const shipState of ['call', 'board']) {
      useGameStore.setState({ shipState });
      expect([look(0), look(-0.3), look(-0.2), look(-0.1), look(-0.2)]).toEqual(['ship', 'fish', 'fish', 'ship', 'ship']);
      expect([talkToNearest(state()), use.mock.calls.length]).toEqual(['ship', 1]);
      look(-0.3);
      expect([talkToNearest(state()), use.mock.calls.length, GameMethods.fishing.out()]).toEqual(['fish', 1, true]);
      cam.position.x += 50; GameMethods.fishing.step(0.1); cam.position.x -= 50;
      use.mockClear();
    }
    lies.z = -6; // she lies across the water they look at
    look(0);
    expect(look(-0.3)).toBe('ship');
    useGameStore.setState({ shipState: null });
    delete GameMethods.ship;
  });
  it('the reel clicks as line comes in, and is still while it is let go', () => {
    const before = state().playSpatialSound, heard = [];
    let holding = false;
    useGameStore.setState({ playSpatialSound: (voice) => { if (voice === 'reelClick') heard.push(holding); } });
    play({ down: () => { holding = true; byButton.down(); }, up: () => { holding = false; byButton.up(); } });
    useGameStore.setState({ playSpatialSound: before });
    expect(heard.length).toBeGreaterThan(20);
    expect(heard.every(Boolean)).toBe(true);
  });
  it('a hit while the fish is in the air does not lose it', () => {
    play({ ...byButton, each: (c) => { if (c.phase === 'land') useGameStore.setState({ isAlive: true, beastCharging: true }); } });
    useGameStore.setState({ beastCharging: false });
    expect(state().fishBook.thunderfin?.n).toBe(1);
  });
  it('the first of a kind pays, the next is supper', () => {
    play(byButton);
    const first = state().coins;
    expect(first).toBe(40);
    play(byButton);
    expect(state().coins - first).toBeLessThan(10);
  });
  const wyrm = (c) => { if (c.phase === 'wait' && !c.prey.monster) c.prey = { id: 'tidewyrm', rarity: 'mythic', cm: 4000, coins: 250, fish: TIDEWYRM, monster: true }, c.runs = TIDEWYRM.stamina; };
  it('the Tidewyrm is beaten the same way, hits whoever stands, and passes under a jump', () => {
    const hurt = vi.fn();
    useGameStore.setState({ damagePlayer: hurt });
    let shown = false;
    play({ ...byButton, each: (c) => { wyrm(c); deeds.grounded = true; shown ||= state().fishMonster; } });
    expect(state().fishBook.tidewyrm?.n).toBe(1);
    expect(shown).toBe(true);
    expect(state().fishMonster).toBe(false);
    expect(hurt).toHaveBeenCalledTimes(TIDEWYRM.stamina);
    hurt.mockClear();
    play({ ...byButton, each: (c) => { wyrm(c); deeds.grounded = !(c.rear > 0); } });
    expect(hurt).not.toHaveBeenCalled();
    expect(state().fishBook.tidewyrm.n).toBe(2);
    deeds.grounded = true;
  });
  it('a line cast from her deck goes where the ship goes, and comes in when the angler leaves her', () => {
    const hull = { x: 480, z: 500, yaw: 0 };
    const turn = (x, z, a) => ({ x: x * Math.cos(a) + z * Math.sin(a), z: z * Math.cos(a) - x * Math.sin(a) });
    GameMethods.ship = {
      aboard: () => true, hull: () => hull,
      fromShip: (p, out) => { const q = turn(p.x - hull.x, p.z - hull.z, -hull.yaw); return out.set(q.x, p.y, q.z); },
      onShip: (p, out) => { const q = turn(p.x, p.z, hull.yaw); return out.set(q.x + hull.x, p.y, q.z + hull.z); },
    };
    const stand = GameMethods.ship.fromShip(cam.position, cam.position.clone());
    expect(GameMethods.fishing.use()).toBe(true);
    fishPose.cast.eta = 0.1;
    fishPose.fx = 500; fishPose.fz = 490;
    for (let i = 0; i < 40; i++) {
      hull.z -= 1.5; hull.yaw += Math.PI / 80;
      GameMethods.ship.onShip(stand, cam.position);
      GameMethods.fishing.step(1 / 60);
    }
    expect(GameMethods.fishing.out(), 'the ship sailed out from under her own angler').toBe(true);
    expect(Math.hypot(fishPose.from.x - cam.position.x, fishPose.from.z - cam.position.z)).toBeLessThan(0.01);
    // It was cast at the bow; she has come a quarter round to port, and it with her.
    expect(fishPose.from.dx).toBeCloseTo(-1); expect(fishPose.from.dz).toBeCloseTo(0);
    GameMethods.ship = null;
    cam.position.x += 9;
    GameMethods.fishing.step(1 / 60);
    expect(GameMethods.fishing.out()).toBe(false);
  });
  it('is not cast in the air', () => {
    deeds.grounded = false;
    expect(GameMethods.fishing.use()).toBe(false);
  });
  it('is not offered to a giant, who has no hands for a rod, and falls from the hand of one who becomes one', () => {
    const tall = (m) => { form.tall = m; GameMethods.fishing.step(1); return [state().fishPrompt, GameMethods.fishing.out()]; };
    try {
      expect(tall(5.6)).toEqual([false, false]);
      expect(GameMethods.fishing.use()).toBe(false);
      expect(tall(1)).toEqual([true, false]);
      expect(GameMethods.fishing.use()).toBe(true);
      expect(tall(5.6)[1]).toBe(false);
    } finally { form.tall = 1; }
  });
});
