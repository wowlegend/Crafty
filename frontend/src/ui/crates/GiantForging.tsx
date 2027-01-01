// GiantForging.tsx: two weapons become a giant one under the player's own hammer. It was a press and a line of green text ("no fanfare", playtest,
// 31 Dec 2026). The giant is theirs from the press on (store forgeGiant), so whoever leaves in the middle loses nothing. Three presses are three blows;
// whoever does not press sees Mara strike them.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { atTheEar } from '../../audio/atTheEar.ts';
import type { Forging } from '../../game/crates.ts';
import { giantGains } from '../../game/giantGains.ts';
import { weaponByName } from '../../game/weapons.ts';
import { useT, type Line } from '../../i18n/i18n.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { RARITY_ORDER } from '../../theme/tokens.ts';
import anvilUrl from '../arms/anvil.webp?url';
import { itemName } from '../menu/names.ts';
import { itemPicture } from '../panels/itemPictures.ts';
import { Button, RarityPips } from '../primitives/index.ts';
import { Plus, WeaponLines } from './weaponText.tsx';

/** From the press to the blow, between two blows, and how long Mara waits for the player, ms; then how long the steel stands white before it is shown. */
const FALLS_MS = 110, REST_MS = 330, WAITS_MS = 2600, WHITE_MS = 760;
export const blowsFor = (made: Pick<Forging, 'kind'>) => (made.kind === 'giant' ? 3 : 1);

const spray = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
/** Sparks off the anvil: up and to the sides, and down again. */
const Sparks = ({ n, seed }: { n: number; seed: number }) => (
  <span className="strike-sparks" aria-hidden>
    {Array.from({ length: n }, (_, i) => {
      const a = (spray(i, seed + 1) - 0.5) * 2.7, d = 60 + spray(i, seed + 2) * 210;
      return <i key={i} style={{ '--x': `${Math.round(Math.sin(a) * d)}px`, '--y': `${Math.round(-Math.cos(a) * d * 0.8)}px`, '--s': `${2 + Math.round(spray(i, seed + 3) * 5)}px`, '--l': `${0.35 + spray(i, seed + 4) * 0.55}s` } as CSSProperties} />;
    })}
  </span>
);

/** A weapon lying on the anvil: its picture, and the same shape again in the colour of its heat. */
const Metal = ({ name, className }: { name: string; className: string }) => {
  const url = itemPicture(name);
  return url && <span className={`strike-metal ${className}`}><img src={url} alt="" draggable={false} /><i style={{ maskImage: `url(${url})` }} /></span>;
};

export function GiantForging({ made, onDone }: { made: Forging; onDone: () => void }) {
  const t = useT(), need = blowsFor(made), stage = useRef<HTMLButtonElement>(null);
  const [falling, setFalling] = useState(0), [struck, setStruck] = useState(0), [shown, setShown] = useState(false);
  const ready = useRef(0);
  const strike = useCallback(() => {
    const now = performance.now();
    if (now < ready.current || falling > struck || struck >= need) return;
    ready.current = now + FALLS_MS + REST_MS;
    setFalling(struck + 1);
  }, [falling, struck, need]);
  useEffect(() => {
    if (falling <= struck) return undefined;
    const id = setTimeout(() => {
      setStruck(falling);
      atTheEar('anvilHit', 0.86 + falling * 0.1);
      if (falling === need) { atTheEar('slam', 0.8); atTheEar('ignite', 0.9); }
    }, FALLS_MS);
    return () => clearTimeout(id);
  }, [falling, struck, need]);
  useEffect(() => {
    if (struck >= need) {
      const id = setTimeout(() => { setShown(true); atTheEar(made.kind === 'giant' ? 'victory' : 'fanfare', 0.92); }, WHITE_MS);
      return () => clearTimeout(id);
    }
    const id = setTimeout(strike, WAITS_MS);
    return () => clearTimeout(id);
  }, [struck, need, strike, made.kind]);
  useEffect(() => { stage.current?.focus({ preventScroll: true }); }, []);

  if (shown) return <GiantShown made={made} onDone={onDone} />;
  return (
    <>
      <div className="crate-stage">
        <button ref={stage} type="button" className="strike" data-testid="giant-anvil" data-struck={struck} aria-label={t('forge.strike')} onPointerDown={(e) => { e.preventDefault(); strike(); }} onClick={(e) => { if (e.detail === 0) strike(); }}
          style={{ '--heat': (struck + 0.25) / need, '--apart': 1 - struck / need } as CSSProperties}>
          <i className="strike-glow" />
          <span key={`shake${struck}`} className={`strike-scene ${struck ? 'strike-hit' : ''}`}>
            <img className="strike-anvil" src={anvilUrl} alt="" draggable={false} />
            {made.kind === 'giant' && struck < need && <Metal name={made.name} className="strike-left" />}
            <Metal name={made.giant} className={made.kind === 'giant' ? struck < need ? 'strike-right' : 'strike-one' : 'strike-one'} />
            {struck > 0 && <><i key={`flash${struck}`} className="strike-flash" /><Sparks key={`sparks${struck}`} n={26 + struck * 16} seed={struck * 7} /></>}
          </span>
          <span key={`hammer${falling}`} className={`strike-hammer ${falling ? 'strike-falls' : ''}`}><img src={itemPicture("Mason's Maul") ?? ''} alt="" draggable={false} /></span>
        </button>
      </div>
      <div className="crate-do strike-do" aria-hidden>
        <p>{t(struck >= need ? 'forge.struck' : 'forge.strike')}</p>
        <span className="strike-count">{Array.from({ length: need }, (_, i) => <i key={i} data-on={i < struck || undefined} />)}</span>
      </div>
    </>
  );
}

/** The giant, as large as it is beside the plain one it was, and what it does that that one did not. */
function GiantShown({ made, onDone }: { made: Forging; onDone: () => void }) {
  const t = useT(), rarity = weaponByName(made.name)?.rarity ?? 'common', step = RARITY_ORDER.indexOf(rarity);
  const held = useGameStore((s) => s.equipment.weapon === made.giant), equip = useGameStore((s) => s.equipItem);
  const gains = giantGains(made);
  return (
    <>
      <div className="crate-stage">
        <div className={`crate-reveal giant-reveal text-rarity-${rarity}`} data-testid="giant-made" data-weapon={made.giant} style={{ '--step': step } as CSSProperties}>
          <div className="crate-light" aria-hidden />
          <div className="crate-prize giant-prize">
            <i className="friend-rays" aria-hidden />
            <img className="giant-was" src={itemPicture(made.name) ?? undefined} alt="" draggable={false} />
            <img src={itemPicture(made.giant) ?? undefined} alt="" draggable={false} />
          </div>
          <div className="crate-told">
            <div className="crate-rarity"><RarityPips rarity={rarity} />{t(`rarity.${rarity}`)}</div>
            <h3>{itemName(t, made.giant)} <Plus name={made.giant} /></h3>
            <p className="prize-gains">{gains.map(({ key, more }) => <span key={key} className="stat-up">+{more}% {t(`giant.${key}` as Line)}</span>)}</p>
            <WeaponLines name={made.giant} temper={made.temper} className="crate-lines" />
          </div>
        </div>
      </div>
      <div className="crate-do">
        {!held && <Button size="lg" data-testid="giant-equip" onClick={() => { equip('weapon', made.giant); atTheEar('grab', 0.8); onDone(); }}>{t('crate.equip')}</Button>}
        <Button size="lg" variant={held ? 'primary' : 'secondary'} data-testid="giant-done" onClick={onDone}>{t(held ? 'giant.good' : 'giant.bag')}</Button>
      </div>
    </>
  );
}
