import { useState } from 'react';
import { saveFile, shareFile, sharesFile, waysToKeep, type Way } from '../game/keepFile.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import { insideApp, isIos } from '../input/insideApp.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { Button, Icon, Modal } from './primitives/index.ts';
import type { IconName } from './primitives/Icon.tsx';
import '../theme/picture.css';

// The picture just taken (render/snapshot.ts), and the ways to keep it that work where the game is played. I, Esc, a click beside it or its X puts it away.

/** On the clipboard as a PNG, the one kind every browser takes there. The promise goes in at once: Safari wants the write inside the press. */
async function copyPicture(file: File) {
  const png = async () => {
    const drawn = await createImageBitmap(file), sheet = new OffscreenCanvas(drawn.width, drawn.height);
    sheet.getContext('2d')!.drawImage(drawn, 0, 0);
    drawn.close();
    return sheet.convertToBlob({ type: 'image/png' });
  };
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })]); return true; } catch { return false; }
}

const LOOK: Readonly<Record<Exclude<Way, 'hold'>, { icon: IconName; say: Line; done: Line }>> = {
  sheet: { icon: 'share', say: 'picture.sheet', done: 'picture.sheet' },
  save: { icon: 'save', say: 'picture.save', done: 'picture.saved' },
  share: { icon: 'share', say: 'picture.share', done: 'picture.share' },
  copy: { icon: 'copy', say: 'picture.copy', done: 'picture.copied' },
};

export const PicturePage = ({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const picture = useGameStore((s) => s.picture);
  const [done, setDone] = useState<Way | null>(null);
  const [refused, setRefused] = useState<readonly Way[]>([]); // offered by the browser, and then not done
  const file = picture?.file;
  const ways = file ? waysToKeep({
    ios: isIos(), inside: insideApp() !== null, shares: !refused.includes('sheet') && !refused.includes('share') && sharesFile(file),
    copies: !refused.includes('copy') && !isTouchDevice() && typeof ClipboardItem === 'function' && !!navigator.clipboard?.write,
  }) : [];
  const act = async (way: Way) => {
    if (!file) return;
    if (way === 'save') saveFile(file);
    const came = way === 'copy' ? (await copyPicture(file) ? 'shared' : 'refused') : way === 'save' ? 'shared' : await shareFile(file);
    if (came === 'shared') setDone(way);
    else if (came === 'refused') setRefused((before) => [...before, way]);
  };
  return (
    <Modal testId="picture-page" label={t('picture.title')} className="picture-page absolute inset-0 bg-ink/80 z-50 select-none animate-fade-in" onClose={onClose}>
      <div className="picture" style={picture ? { '--shape': picture.width / picture.height } : undefined}>
        <div className="picture-sheet">
          {picture && <img src={picture.src} alt={t('picture.title')} data-testid="picture" draggable={!isTouchDevice()} />}
          <button type="button" aria-label={t('ui.close')} onClick={onClose} data-testid="picture-close" className="picture-close"><Icon name="close" size={20} /></button>
        </div>
        <div className="picture-ways">
          {ways.map((way, i) => (way === 'hold' ? <p key={way}>{t('picture.hold')}</p> : (
            <Button key={way} variant={i || done === way ? 'secondary' : 'primary'} className="min-h-[46px]" onClick={() => void act(way)} data-testid={`picture-${way}`}>
              <Icon name={done === way ? 'check' : LOOK[way].icon} size={20} />{t(done === way ? LOOK[way].done : LOOK[way].say)}
            </Button>
          )))}
        </div>
      </div>
    </Modal>
  );
};
