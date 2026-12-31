// DanceLayer.tsx: the dances to choose from, by their numbers or a press: those still to be learnt say after how many nights. Its key and its round button
// are its own while nobody else is there; with friends the bar of what one says to them leads to it (net/ui/CoopLayer.tsx).
import { useEffect, useRef } from 'react';
import { dance, DANCES, dancesKnown, ownDance } from '../game/dances.ts';
import { useBand } from '../game/danceBand.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { mergeStrings } from '../night/nightStrings.js';
import { useT } from '../i18n/i18n.ts';
import { padPlay } from '../input/gamepad.ts';
import { usePad } from '../input/pad.ts';
import { keyOf, takeDigits } from '../input/bindings.ts';
import { digitsTaken, getInput } from '../input/inputState.ts';
import { isInputLive } from '../input/inputLive.ts';
import { useActiveInput } from '../input/useActiveInput.ts';
import { useHudMode } from './hudLayout.ts';
import { Icon, Key } from './primitives/index.ts';
import { DANCE_STRINGS } from '../dance/danceStrings.ts';
import '../theme/fightPad.css'; // the round button's look
import '../theme/emotes.css';

mergeStrings(DANCE_STRINGS);

const PICTURES = import.meta.glob<string>('./dances/*.webp', { query: '?url', import: 'default', eager: true });
const shut = () => useBand.setState({ open: false });
/** The `n`th dance, counted from 0, begins, or the one that is danced ends, and the bar goes; one that is not learnt does nothing. */
function pick(n: number) {
  const it = DANCES[n];
  if (!it || !dancesKnown().includes(it)) return;
  dance(ownDance() === it.id ? null : it.id);
  shut();
}

function Bar({ keys }: { keys: boolean }) {
  const t = useT(), pad = usePad(), bar = useRef<HTMLDivElement>(null), known = dancesKnown();
  useEffect(() => { if (pad) bar.current?.querySelector('button')?.focus(); }, [pad]);
  useEffect(() => {
    takeDigits(true);
    const down = (e: KeyboardEvent) => {
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (digit && !e.repeat && digitsTaken() && isInputLive(useGameStore.getState(), getInput().active)) pick(Number(digit[1]) - 1);
    };
    window.addEventListener('keydown', down, true);
    padPlay.tiles = shut;
    return () => { takeDigits(false); window.removeEventListener('keydown', down, true); padPlay.tiles = null; };
  }, []);
  return (
    <div ref={bar} className="emotes dances" data-testid="dances">
      {DANCES.map((d, i) => {
        const has = known.includes(d);
        return (
          <button key={d.id} type="button" data-testid={`dance-${d.id}`} aria-disabled={!has} className="emote cut" onClick={() => pick(i)}>
            {keys && !pad && has && <Key>{i + 1}</Key>}
            <img src={PICTURES[`./dances/${d.id}.webp`]} alt="" draggable={false} />
            {has ? t(`dance.${d.id}`) : t('dance.after', { n: d.from })}
          </button>
        );
      })}
    </div>
  );
}

export default function DanceLayer() {
  const t = useT(), mode = useHudMode(), active = useActiveInput(), started = useGameStore((s) => s.gameStarted), { open, friends } = useBand(), keys = mode === 'keys';
  useEffect(() => {
    if (friends) return undefined;
    const down = (e: KeyboardEvent) => {
      if (!e.repeat && !e.metaKey && !e.ctrlKey && keyOf(e) === 'KeyY' && isInputLive(useGameStore.getState(), getInput().active)) useBand.setState((s) => ({ open: !s.open }));
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [friends]);
  useEffect(() => { if (!active) shut(); }, [active]);
  if (!started || !active) return null;
  return (
    <div className="hud coop" data-hud={mode}>
      {open && <Bar keys={keys} />}
      {!keys && !friends && <button type="button" data-touch-btn className="fp coop-say" data-testid="dance-open" aria-label={t('dance.dance')} aria-expanded={open} onClick={() => useBand.setState({ open: !open })}><Icon name="music" size={24} /></button>}
    </div>
  );
}
