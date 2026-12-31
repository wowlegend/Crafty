// nightFilm.ts: the end of a lord, filmed: the last seconds before it falls or wins, upright, with its name over them and where to play under them. It goes with the
// night that is sent (SendNight.tsx). Filmed only where it costs the game nothing that a player would see: on a computer whose browser packs
// films by itself, and never again on a page where it slowed the game down.
import { create } from 'zustand';
import { useGameStore } from '../../store/useGameStore.tsx';
import { isWorldFrozenNow } from '../../game/worldClock.ts';
import { leadsWorld } from '../../net/company.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { framesDrawn } from '../../render/filmTap.ts';
import type { Say } from '../../i18n/i18n.ts';
import { nightLords } from '../lords/fight.ts';
import { moment } from '../lords/run.ts';
import type { Lord } from '../lords/rules.ts';
import { registerTestHook } from '../../devtest/testBridge.ts';
import { GameMethods } from '../../GameMethods.ts';
import type { openCamera } from './camera.ts';

type Camera = Awaited<ReturnType<typeof openCamera>>;
export interface NightFilm { night: number; file: File; url: string }
export const useNightFilm = create<{ film: NightFilm | null }>(() => ({ film: null }));

const LOOK_MS = 250;
/** It is filmed from so much of it on, and so long after its end. */
const NEAR = 0.35, AFTER_MS = 2200;
/** A game that draws less than this share of the frames it drew before is slowed down by it. */
const SLOWS = 0.8;
/** Fewer than so many a second make no film worth sending, and have nothing to spare for one. */
const FEWEST = 24;

/** Whether the film is worth beginning, and whether what is being filmed goes on: pure, for the test. */
export const nearEnd = (left: number, full: number) => full > 0 && left > 0 && left / full <= NEAR;

/** `anyway`: however slow the game is, for a test on a machine that draws eight a second. */
export function watchFilm(say: Say, anyway = false) {
  if (isTouchDevice()) return () => {};
  let camera: Camera | null = null, opening = false, of: Lord | null = null, never = false, before = 0, seen = framesDrawn(), at = performance.now(), slow = 0;
  let endedAt = 0, stood = false;
  const playedOn = () => { endedAt ||= performance.now(); return performance.now() - endedAt >= AFTER_MS; };
  const drop = () => { camera?.off(); camera = null; of = null; };
  async function open(lord: Lord) {
    opening = true;
    of = lord;
    try {
      const [cam, words] = await Promise.all([import('./camera.ts'), import('./words.ts')]), codec = await cam.pickCodec();
      if (!codec) { never = true; return; }
      const made = await cam.openCamera(codec, words.over(say, lord), (c) => words.card(c, say, lord, moment.end === 'won'));
      if (of === lord) camera = made; else made.off();
    } catch (why) { never = true; console.warn('[film]', why); } finally { opening = false; }
  }
  async function finish(done: Camera, lord: Lord) {
    camera = null;
    of = null;
    const data = await done.done().catch((why: unknown) => { console.warn('[film]', why); done.off(); return null; });
    if (!data) { never = true; return; }
    const was = useNightFilm.getState().film, file = new File([data as Uint8Array<ArrayBuffer>], `crafty-night-${lord.night}.mp4`, { type: 'video/mp4' });
    if (was) URL.revokeObjectURL(was.url);
    useNightFilm.setState({ film: { night: lord.night, file, url: URL.createObjectURL(file) } });
  }
  // The lord as it stands, `share` of it the less.
  registerTestHook('nightFilm', (share = 0) => {
    if (share) for (const e of nightLords()) GameMethods.damageMob?.(e.id, e.maxHealth * share, 'physical', 'player');
    return { left: nightLords().reduce((sum, e) => sum + e.health, 0), full: moment.full, end: moment.end, films: !!camera, never, before, film: useNightFilm.getState().film?.url ?? null };
  });
  const beat = setInterval(() => {
    const now = performance.now(), n = framesDrawn(), rate = (n - seen) / (now - at) * 1000;
    seen = n; at = now;
    if (document.hidden || isWorldFrozenNow(now)) { // a paused game draws a frame every two seconds
      if (stood && moment.end && camera && of) void finish(camera, of); // it may be paused to send this very night
      stood = true;
      return;
    }
    if (stood) { stood = false; return; } // and the beat after it is half of that
    if (!camera) before = before ? before * 0.8 + rate * 0.2 : rate;
    else if (!anyway && rate < before * SLOWS) { if ((slow += 1) >= 6) { never = true; drop(); console.info(`[film] it slowed the game down, from ${before.toFixed(0)} to ${rate.toFixed(0)} a second, and is over`); return; } } else slow = Math.max(0, slow - 1);
    if (never || opening || (!camera && !anyway && before < FEWEST)) return;
    const { lord, end } = moment, s = useGameStore.getState();
    if (camera && of) {
      if (camera.broken()) { never = true; drop(); } else if (lord !== of && !end) drop();
      else if (end && playedOn()) void finish(camera, of);
      return;
    }
    if (lord && !end && leadsWorld() && !s.missionShot && nearEnd(nightLords().reduce((sum, e) => sum + e.health, 0), moment.full)) { endedAt = 0; slow = 0; void open(lord); }
  }, LOOK_MS);
  return () => { clearInterval(beat); drop(); };
}
