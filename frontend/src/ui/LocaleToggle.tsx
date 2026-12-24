import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { Button } from './primitives/Button.tsx';

// The locale chip. Label shows the OTHER locale (en -> "中文", zh-CN -> "EN"). The Chinese lines come over the line at the first flip
// (store setLocale), asked for again until they do: the chip says so meanwhile, and a second press takes it back.
export function LocaleToggle({ className }: { className?: string }) {
  const t = useT();
  const choice = useGameStore((s) => s.localeChoice);
  const coming = useGameStore((s) => s.localeChoice !== s.locale);
  const setLocale = useGameStore((s) => s.setLocale);
  return (
    <Button variant="ghost" size="sm" className={className} aria-label={t('a11y.language')} aria-busy={coming} data-testid="locale-toggle"
      onClick={() => setLocale(choice === 'en' ? 'zh-CN' : 'en')}>
      <span role="status" className={coming ? 'animate-pulse' : undefined} style={{ fontFamily: "system-ui, sans-serif" }}>{t(coming ? 'ui.localeComing' : 'ui.locale')}</span>
    </Button>
  );
}
