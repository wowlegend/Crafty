// LawLines.tsx: the laws of a day in words: each by its sign, its name and what it does; and while the road is walked, the signs and the names alone.
import { useT } from '../../i18n/i18n.ts';
import { LAW_COLOR, type RoadLaw } from './laws.ts';

/** Each one's sign, a filled shape in a 24-unit square. */
const SIGNS: Readonly<Record<RoadLaw, string>> = {
  moon: 'M15.500 1.800A10.500 10.500 0 1 0 22 16.600 8.600 8.600 0 0 1 15.500 1.800z',
  glass: 'M12 .8L20.500 9 12 23.200 3.500 9zM12 4.600L7.200 9.300 12 17.600z',
  burst: 'M12 .5l2.500 6.300 6.300-3.600-3 6.500L23.500 12l-5.700 2.300 3 6.500-6.300-3.600L12 23.500l-2.500-6.300-6.300 3.600 3-6.500L.500 12l5.700-2.300-3-6.500 6.300 3.600z',
  giants: 'M9 1.200h6v5.300H9zM4 8h16v8.200h-3V23h-4v-5h-2v5H7v-6.800H4z',
  tiny: 'M3 9.500h3v3H3zM2 13.500h5V19H2zM10.500 7.500h3v3h-3zM9.500 11.500h5V17h-5zM18 9.500h3v3h-3zM17 13.500h5V19h-5z',
  storm: 'M14.500 1L4.500 14h6.300L9 23 19.500 9.500h-6.600z',
  fling: 'M2 8.200h12.700a2.200 2.200 0 1 0-2.200-2.200H9.900a4.800 4.800 0 1 1 4.800 4.800H2zM2 12.200h16.700a4.500 4.500 0 1 1-4.500 4.500h2.600a1.900 1.900 0 1 0 1.900-1.900H2zM2 16.200h6.700a3.700 3.700 0 1 1-3.700 3.700h2.500a1.200 1.200 0 1 0 1.200-1.200H2z',
  magic: 'M12 .8l2.700 8.500L23.200 12l-8.500 2.700L12 23.200l-2.700-8.500L.8 12l8.500-2.700z',
  thirst: 'M8.500 1h7v3h-1.200v4.200l5.200 9.600A3.600 3.600 0 0 1 16.300 23H7.700a3.600 3.600 0 0 1-3.200-5.200l5.200-9.600V4H8.500zM11.600 9.800L7 19h10z',
  twice: 'M12 2a10 10 0 0 1 9.300 6.300L23.500 7l-.6 7.600-6.600-3.700 2.300-1.200A7 7 0 0 0 5.500 9.400l-2.700-1.300A10 10 0 0 1 12 2zM12 22a10 10 0 0 1-9.300-6.300L.5 17l.6-7.600 6.600 3.700-2.300 1.200a7 7 0 0 0 13.100.3l2.700 1.300A10 10 0 0 1 12 22z',
  swift: 'M1.500 4l9 8-9 8V4zM12 4l10.500 8L12 20z',
  gifts: 'M10.300 1.500h3.400v7.300l6.300-3.700 1.700 3-6.300 3.900 6.300 3.900-1.700 3-6.300-3.700v7.300h-3.400v-7.300L4 18.900l-1.700-3L8.600 12 2.300 8.100l1.700-3 6.300 3.700z',
  gold: 'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 7l4 5-4 5-4-5z',
};
const Sign = ({ law, size }: { law: RoadLaw; size: number }) => <svg viewBox="0 0 24 24" width={size} height={size} className="shrink-0" aria-hidden><path d={SIGNS[law]} fill={LAW_COLOR[law]} fillRule="evenodd" /></svg>;

/** `whole`: with what each one does; `small`: only their signs. */
export function LawLines({ laws, whole, small }: { laws: readonly RoadLaw[]; whole?: boolean; small?: boolean }) {
  const t = useT();
  if (small) return <>{laws.map((law) => <span key={law} data-law={law} role="img" aria-label={t(`lanterns.law.${law}`)} className="flex items-center rounded-full p-1" style={{ background: 'rgba(18,12,14,0.72)', border: `1px solid ${LAW_COLOR[law]}` }}><Sign law={law} size={16} /></span>)}</>;
  return whole
    ? <div data-testid="road-laws" className="road-wide mt-1 flex flex-col gap-1 text-left">{laws.map((law) => (
        <div key={law} data-law={law} className="flex items-center gap-2 rounded-md px-2 py-0.5" style={{ background: 'rgba(18,12,14,0.72)', border: `1px solid ${LAW_COLOR[law]}88` }}>
          <Sign law={law} size={26} />
          <span className="text-base leading-snug text-text [@media(max-height:620px)]:text-sm [@media(max-height:620px)]:leading-tight"><b style={{ color: LAW_COLOR[law] }}>{t(`lanterns.law.${law}`)}.</b> {t(`lanterns.law.${law}.does`)}</span>
        </div>))}</div>
    : <div data-testid="road-laws" className="mt-1 flex flex-wrap justify-center gap-1">{laws.map((law) => (
        <span key={law} data-law={law} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sm font-bold leading-none" style={{ background: 'rgba(18,12,14,0.72)', color: LAW_COLOR[law] }}><Sign law={law} size={14} />{t(`lanterns.law.${law}`)}</span>))}</div>;
}
