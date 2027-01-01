// ShopWatch.tsx: what the shop does beside its page (ui/shop/ShopPage.tsx). It asks once, as a game begins, whether this site sells anything, and where it does not, nothing more happens. Where it does, the
// great moments are kept for the storybook from here on, the pack is shown at the two moments that offers.ts allows, and whoever comes back from paying is met at the title. It also says whose
// name stands in the wall by the fire, which was paid for and stays with the shop shut.
import { useEffect } from 'react';
import { EVENTS, on } from '../game/eventBus.ts';
import { getStance } from '../game/combatStance.ts';
import { childAt, useOwnHero } from '../game/heroes.ts';
import { story } from '../game/road.ts';
import { isCalm } from '../game/vitality.ts';
import { worldNow } from '../game/worldClock.ts';
import { isInputLive } from '../input/inputLive.ts';
import { getInput } from '../input/inputState.ts';
import { readCard } from '../net/card.ts';
import { hadHero, lookUp, useKeptHero } from '../net/keptHero.ts';
import { inCompany } from '../net/players.ts';
import { leadsWorld } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { isTheDawn, tell, wasTold } from './offers.ts';
import { cameBack, useTill } from './till.ts';

/** The dawn has its own words and lights first; then a quiet moment is waited for, and none comes late in the day. */
const AFTER_MS = 9000, LOOK_MS = 1500, TILL_MS = 120_000;

/** Nothing is being fought, fled, flown or built, and no page is up. */
function quiet(): boolean {
  const s = useGameStore.getState();
  return isInputLive(s, getInput().active) && s.isDay && !s.siege && !s.bossActive && !s.giantFight && !s.shrineHold && !inCompany() && isCalm(getStance(), s.lastHurtAt, worldNow());
}

export default function ShopWatch() {
  const open = useKeptHero((s) => s.shop), owned = useKeptHero((s) => s.owns.includes('founder')), started = useGameStore((s) => s.gameStarted);

  // Back from Stripe's page, which was left from here: the address is cleaned before anything else, so that no reload asks again.
  useEffect(() => {
    const asked = new URLSearchParams(location.search), session = asked.get('bought'), door = asked.has('shop');
    if (session === null) { if (door || hadHero()) void lookUp().then(() => { if (door && useKeptHero.getState().shop) useGameStore.getState().setShowShop(true, asked.get('shop') === 'dawn' ? 'dawn' : 'shelf'); }); return; } // `/?shop` is its own door, where it is open; `?shop=dawn` is the first morning's card
    history.replaceState(null, '', location.pathname);
    void lookUp().then(() => cameBack(session));
    useTill.setState({ back: { state: 'asking', item: 'founder', session } });
    useGameStore.getState().setShowShop(true, 'back');
  }, []);

  // Whoever only looks at the title is no reason to ask.
  useEffect(() => { if (started && useKeptHero.getState().state === null) void lookUp(); }, [started]);

  // Somebody else paid for it, or it came with the hero to this device: met once, at the title.
  useEffect(() => {
    if (!owned || started || wasTold('welcome') || useTill.getState().back) return;
    useTill.setState({ back: { state: 'paid', item: 'founder', session: '' } });
    useGameStore.getState().setShowShop(true, 'back');
  }, [owned, started]);

  useEffect(() => {
    if (!open || !started) return undefined;
    let stop = () => {}, gone = false;
    void import('../book/moments.ts').then((m) => { if (!gone) stop = m.keepMoments(); }, () => { /* the book has fewer pictures */ });
    return () => { gone = true; stop(); };
  }, [open, started]);

  useEffect(() => {
    if (!open || owned || wasTold('dawn')) return undefined;
    let fell = -1, timer = 0;
    const offs = [
      on(EVENTS.risen, () => { fell = useGameStore.getState().nightCount; }),
      on(EVENTS.dawn, (night) => {
        const s = useGameStore.getState(), from = Date.now();
        if (!isTheDawn({ night, open, owns: useKeptHero.getState().owns, told: wasTold('dawn'), ownStory: story.told && leadsWorld(), child: childAt(useOwnHero.getState().hero), lit: s.hearthLit === true && s.hearthFlame > 0, lost: s.fireOutOn === night || fell === night })) return;
        const look = () => {
          if (Date.now() - from > TILL_MS || wasTold('dawn')) return;
          if (!quiet()) { timer = window.setTimeout(look, LOOK_MS); return; }
          tell('dawn');
          useGameStore.getState().setShowShop(true, 'dawn');
        };
        clearTimeout(timer);
        timer = window.setTimeout(look, AFTER_MS);
      }),
    ];
    return () => { clearTimeout(timer); for (const off of offs) off(); };
  }, [open, owned]);

  useEffect(() => {
    if (!leadsWorld() || !story.told) return undefined;
    useGameStore.setState({ keeper: owned ? { name: readCard().name } : null });
    return undefined;
  }, [owned, started]);
  return null;
}
