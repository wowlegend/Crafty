// RaidBar.tsx: who is being fought at sea, on the screen: her captain's name and what is left of her, and on the line at the top what to do about her.
import { useT } from '../../i18n/i18n.ts';
import { keyName, usePad } from '../../input/pad.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { foeOf } from './captains.ts';

export function RaidBar() {
  const t = useT(), fight = useGameStore((s) => s.raid);
  if (!fight) return null;
  const { who } = foeOf(fight.n), name = t(who.name), frac = Math.max(0, fight.left / fight.whole);
  return (
    <div data-testid="raid-bar" className="boss raid" role="meter" aria-label={name} aria-valuenow={fight.left} aria-valuemin={0} aria-valuemax={fight.whole}>
      <div className="boss-name halo">{name}</div>
      <div className="boss-line">
        <i className="boss-lost" style={{ transform: `scaleX(${frac})` }} />
        <i data-fill style={{ transform: `scaleX(${frac})` }} />
        {Array.from({ length: fight.whole - 1 }, (_, i) => <span key={i} className="boss-notch" style={{ left: `${((i + 1) / fight.whole) * 100}%` }} />)}
      </div>
    </div>
  );
}

export function RaidTip() {
  const t = useT(), fight = useGameStore((s) => s.raid);
  usePad(); // keyName's answer changes with it
  if (!fight) return null;
  return <div data-testid="objective-line" data-raid={fight.comes ? 'comes' : 'on'} className="objective halo"><span>{t(fight.comes ? 'raid.comes' : foeOf(fight.n).who.tip, { fire: keyName('LMB') })}</span></div>;
}
