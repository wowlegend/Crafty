import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { Button } from './primitives/Button.tsx';

// The locale chip. Label shows the OTHER locale (en -> "中文", zh-CN -> "EN").
// Flipping to zh-CN triggers the lazy CJK load via the store's setLocale.
export function LocaleToggle({ className }: { className?: string }) {
  const t = useT();
  const locale = useGameStore((s) => s.locale);
  const setLocale = useGameStore((s) => s.setLocale);
  return (
    <Button variant="ghost" size="sm" className={className} aria-label={t('a11y.language')} data-testid="locale-toggle"
      onClick={() => setLocale(locale === 'en' ? 'zh-CN' : 'en')}>
      <span style={{ fontFamily: "system-ui, sans-serif" }}>{t("ui.locale")}</span>
    </Button>
  );
}
