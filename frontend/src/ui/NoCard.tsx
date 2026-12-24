import { useT } from '../i18n/i18n.ts';
import { reloadPage } from '../game/pageReload.ts';
import { Standstill } from './Standstill.tsx';

/** Where the browser gives no graphics card to draw the world with (render/rendererBackend.ts): what would, over the title, whose Start leads nowhere here. */
export function NoCard() {
  const t = useT();
  return <Standstill solid first role="alertdialog" testId="no-card" title={t('noCard.title')} text={t('noCard.text')} action={t('noCard.again')} onAction={() => reloadPage()} />;
}
