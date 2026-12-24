// Curtain.tsx: what a new player sees between pressing Start and the opening film (night/opening.ts): the great ring drawing itself
// in light, over the film's first line, so that nobody's first sight of the world is a land with half its houses, or a black screen
// that might have stopped. It goes up when the film begins, or when it has been waited for long enough, and then none comes.
import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { curtainDown } from '../input/inputLive.ts';
import { worldNow } from '../game/worldClock.ts';
import { filmCovers, useRecorded } from '../night/recorded/recorded.ts';
import { ARCS } from './hud/RoadLine.tsx';

/** With no film by then the game begins without one, ms of play: somebody who paused, or answered a message, has not waited. */
const LONGEST_MS = 24000;

export function Curtain() {
  const t = useT();
  const down = useGameStore(curtainDown), told = useRecorded((s) => s.is === 'left'), covered = useRecorded(filmCovers);
  // Under the recorded film the ring went on glowing where nobody sees it, painted and blurred anew for each of the film's pictures.
  const up = down && !covered;
  useEffect(() => {
    if (!down) return undefined;
    const from = worldNow(), id = setInterval(() => { if (worldNow() - from >= LONGEST_MS) useGameStore.setState({ opened: true }); }, 250);
    return () => clearInterval(id);
  }, [down]);
  // Its box stays in the page once it has gone up: a finger is told of only through what it came down on, and a thumb set down on
  // the black would steer nothing till it was lifted. Nor may the black let it through, on to a Pause or a Bag that nobody sees.
  return (
    <div className="curtain" role="status" hidden={!down} data-testid={down ? 'curtain' : undefined}>
      {up && <svg viewBox="0 0 32 32" aria-hidden="true">{ARCS.map(({ id, d }, i) => <path key={id} d={d} style={{ animationDelay: `${i * 420}ms` }} />)}</svg>}
      {up && !told && <span>{t('story.open.ring')}</span>}
    </div>
  );
}
