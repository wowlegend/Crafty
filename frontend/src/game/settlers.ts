// settlers.ts: the four who walk the roads (render/characterModels.ts), each one of them for life by its id, and what two of them have for whoever they meet:
// the pedlar's tea, and the singer's tune, which is danced to (dances.ts). Each page's own: a friend gets a cup of their own.
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import { settlerOf } from '../utils/settlerOf.ts';
import { type DanceId, dances, nextDance, ownDance, SINGER, takeDance } from './dances.ts';

const PEDLAR = 2, SINGS = 3;

/** What she sings. Everybody knows it. */
export const SONG: DanceId = 'jig';
/** She strikes up for whoever comes so near, m, and goes on till they are so far, or so long, ms. Then she wants to be left and met again. */
const HEARS_M = 16, LEFT_M = 24, SINGS_MS = 100_000;
/** Whoever dances so near her, m, for so long, ms, is taught one. */
const WITH_M = 7, TAUGHT_MS = 6000;
const NEAR_M = 3.5, CUP = 0.5, SAYS_MS = 6000;

export type RoadLine = 'settler.tea' | 'settler.tea.well' | 'settler.song' | 'settler.song.learnt' | 'settler.song.all';
interface Met { sings: number; danced: number; gave: boolean; line: RoadLine | null; until: number }
const met = new WeakMap<object, Met>();
type Walks = { id: unknown } & Pick<Mob, 'position' | 'doing' | 'sings'>;
type Has = Pick<GameState, 'isDay' | 'isAlive' | 'playerHealth' | 'maxHealth' | 'healPlayer' | 'addCoins'>;

/**
 * Asked a few times a second, `far` metres from the player, at `now` on the page's clock: what this one has to say for themselves, or null.
 * `teaches` hears of a dance the player has just been taught.
 */
export function meets(e: Walks, far: number, s: Has, now: number, teaches: (id: DanceId) => void): RoadLine | null {
  const who = settlerOf(e.id);
  if (who !== PEDLAR && who !== SINGS) return null;
  let m = met.get(e);
  if (!m) met.set(e, m = { sings: 0, danced: 0, gave: false, line: null, until: 0 });
  if (who === PEDLAR) {
    if (far > NEAR_M || !s.isAlive) return null;
    if (!m.gave && s.playerHealth < s.maxHealth * 0.9) { m.gave = true; s.healPlayer(Math.ceil(s.maxHealth * CUP)); m.line = 'settler.tea'; m.until = now + SAYS_MS; }
    return now < m.until ? m.line : m.gave ? null : 'settler.tea.well';
  }
  if (far > LEFT_M) m.sings = 0; else if (!m.sings && far < HEARS_M) m.sings = now;
  const sings = !!m.sings && s.isDay && now - m.sings < SINGS_MS;
  e.sings = sings;
  e.doing = sings ? 'sing' : undefined;
  if (!sings) return null;
  dances(SINGER + String(e.id), SONG, e.position, now);
  const beside = far < WITH_M && !!ownDance();
  if (!beside) m.danced = 0; else if (!m.danced) m.danced = now;
  if (beside && !m.gave && now - m.danced > TAUGHT_MS) {
    const id = nextDance();
    m.gave = true;
    m.line = id && takeDance(id) ? 'settler.song.learnt' : 'settler.song.all';
    m.until = now + SAYS_MS;
    if (m.line === 'settler.song.learnt') teaches(id!); else s.addCoins(5);
  }
  return now < m.until ? m.line : far < NEAR_M && !m.gave && !beside ? 'settler.song' : null;
}
