// bar.tsx: the giant's name and what is left of it, over the fight: a mark for each crystal, gold once it is broken and that
// part of the giant mended, and the life of the one that is next, grey while its stone is still on.
import { useGameStore } from '../../store/useGameStore.jsx';
import { useWords } from '../../store/words.ts';
import { useT } from '../../i18n/i18n.js';
import { CRUST } from './brain.ts';
import { ALL_CRYSTALS } from './rules.ts';
import { giantTier } from './tiers.ts';

export function GiantBar() {
  const t = useT();
  const f = useGameStore((s) => s.giantFight);
  const whole = useWords((w) => w.card === 'whole'), told = useGameStore((s) => whole && !!s.missionCard?.id.startsWith('mission.giant')); // its card stands where this does
  if (!f || told || f.act === 'rise' || f.crystal >= ALL_CRYSTALS) return null;
  const { name } = giantTier(f.tier), crusted = f.crust > 0;
  const share = crusted ? f.crust / CRUST : f.hp / Math.max(1, f.full);
  return (
    <div data-testid="giant-bar" className="boss" role="meter" aria-label={t(name.key, name.vars)} aria-valuemin={0} aria-valuemax={ALL_CRYSTALS} aria-valuenow={ALL_CRYSTALS - f.crystal}>
      <div className="boss-name halo">{t(name.key, name.vars)}</div>
      <div className="boss-crystals">
        {Array.from({ length: ALL_CRYSTALS }, (_, i) => <i key={i} data-is={i < f.crystal ? 'mended' : i > f.crystal ? 'whole' : crusted ? 'stone' : 'bare'} data-great={i === ALL_CRYSTALS - 1 || undefined} />)}
      </div>
      <div className="boss-line" data-stone={crusted || undefined}>
        <i className="boss-lost" style={{ transform: `scaleX(${share})` }} />
        <i data-fill style={{ transform: `scaleX(${share})` }} />
      </div>
    </div>
  );
}
