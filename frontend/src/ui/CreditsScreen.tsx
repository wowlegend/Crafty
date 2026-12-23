import React from 'react';
import { MenuPage, Heading } from './menu/MenuPage.jsx';
import { useT } from '../i18n/i18n.ts';

const Row = ({ name, href, licence }: { name: string; href?: string; licence: string }) => (
  <div className="credit"><b>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{name}</a> : name}</b><small>{licence}</small></div>
);

/** Whose work the game stands on, each under the licence it asks to be named by. */
export const CreditsScreen = React.memo(({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) => {
  const t = useT();
  return (
    <MenuPage testId="credits-panel" label={t('credits.title')} onClose={onClose} onBack={onBack}>
      <div className="menu-scroll credits">
        <section>
          <Heading>{t('credits.fonts_heading')}</Heading>
          <Row name="Grenze" licence="OFL" />
          <Row name="Alegreya Sans" licence="OFL" />
          <Row name={t('credits.font_xiaowei')} licence="OFL" />
          <Row name={t('credits.font_puhuiti')} licence={t('credits.license_free_commercial')} />
        </section>
        <section>
          {/* earshot's MIT licence asks for its notice (public/sfx/CREDITS.md holds it whole) */}
          <Heading>{t('credits.sounds_heading')}</Heading>
          <Row name="earshot, Leon Lin" href="https://github.com/Leonxlnx/earshot" licence="MIT" />
          <p className="menu-key">{t('credits.sounds_note')}</p>
          <p className="menu-key" style={{ marginTop: 22 }}>{t('credits.built_with')}</p>
        </section>
      </div>
    </MenuPage>
  );
});
