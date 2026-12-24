import { Component, type ReactNode } from 'react';
import { useT } from '../i18n/i18n.ts';
import { reloadPage } from '../game/pageReload.ts';
import { NoDevice } from '../render/pageDevice.ts';
import { Standstill } from './Standstill.tsx';

/** Where the browser gives no graphics card to draw the world with (render/rendererBackend.ts): what would, over the title, whose Start leads nowhere here. One that
 *  has WebGPU is new enough, and its graphics may be there again in a moment. */
export function NoCard() {
  const t = useT(), [title, text] = globalThis.navigator?.gpu ? [t('noCard.nowTitle'), t('noCard.nowText')] : [t('noCard.title'), t('noCard.text')];
  return <Standstill solid first role="alertdialog" testId="no-card" title={title} text={text} action={t('noCard.again')} onAction={() => reloadPage()} />;
}

/** The world's scene, or the same word where its card went for good while it was being set up. */
export class OrNoCard extends Component<{ children?: ReactNode }, { error: unknown }> {
  override state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (error instanceof NoDevice) return <NoCard />;
    throw error;
  }
}
