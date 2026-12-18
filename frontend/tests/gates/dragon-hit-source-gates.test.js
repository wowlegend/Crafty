// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { launchFireball, stepFireball, fireballSource, lavaBurns } from '../../src/game/dragonMoves.js';

// AUDIT:ultra-1101:5-render-2: the dragon's fireball and lava hits point the damage glow at where they came from,
// through the real store's damagePlayer and the same pure steps and source points BossEntity uses. The player faces
// north (camera yaw 0), so a hit from the east reads at +90 degrees and one from the west at -90.
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;
const angle = () => useGameStore.getState().lastHitDir?.angle;

describe('the dragon\'s ranged hits show where they came from', () => {
  let initial;
  beforeEach(() => {
    initial = useGameStore.getState();
    useGameStore.setState({ isAlive: true, _spawnTime: 0, damageLockouts: {}, lastHitDir: null, playerPosition: [0, 50, 0], gameCamera: { rotation: { y: 0 } } });
  });
  afterEach(() => useGameStore.setState(initial, true));

  it('a fireball from a mouth to the east reads from the east, though the player stands east of its mark', () => {
    // The mark is 1 m west of the player: the burst point itself would read from the west.
    const player = { x: 0, y: 50, z: 0 };
    const f = launchFireball({ x: 24, y: 60, z: 0 }, { x: -1, y: 50, z: 0 });
    let outcome = 'flying';
    for (let k = 0; k < 200 && outcome === 'flying'; k++) outcome = stepFireball(f, 1 / 60, player);
    expect(outcome, 'SETUP: the fireball burst on the player').toBe('hit');
    useGameStore.getState().damagePlayer(10, 'Dragon Fireball impact', fireballSource(f));
    expect(angle()).toBeCloseTo(EAST, 1);
  });

  it('a lava zone centred west of the player reads from the west', () => {
    const zone = { x: -2, y: 50, z: 0 };
    expect(lavaBurns(zone, { x: 0, y: 50, z: 0 }), 'SETUP: the zone burns the player').toBe(true);
    useGameStore.getState().damagePlayer(4, 'Burning Lava AOE', [zone.x, zone.y, zone.z]);
    expect(angle()).toBeCloseTo(WEST, 5);
  });
});
