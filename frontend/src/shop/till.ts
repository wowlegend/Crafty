// till.ts: the page's side of the shop (cloud/till.ts is the other): what is sold and for how much, the way to Stripe's own page and back from it, and what was bought. Nothing here decides
// who owns what: the server asks Stripe, and the page is told (net/keptHero.ts `owns`). A site that sells nothing says so with the hero (`shop`), and then nobody sees any of this.
import { create } from 'zustand';
import { askTill, askTillSurely, ownsNow, useKeptHero } from '../net/keptHero.ts';
import { readCard } from '../net/card.ts';
import { isSold, type Bought, type Came, type OnSale, type Sold } from '../data/shop.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { savePosition } from '../game/saveSchema.ts';

/** What stands in the way, as the page says it (shop/words.ts `shop.why.*`). */
export type Why = 'offline' | 'busy' | 'sold' | 'signin' | 'late' | 'stripe' | 'shut';
interface Till {
  /** null until it was heard. */
  items: readonly OnSale[] | null;
  /** Whom to write to about a payment, and who the seller is on the receipt. */
  contact: string;
  seller: 'stripe' | 'own';
  bought: readonly Bought[];
  why: Why | null;
  busy: boolean;
  /** Somebody came back from Stripe's page: what came of it. 'asking' till the server has asked; 'no' for who gave up. */
  back: { state: Came | 'asking' | 'no' | 'unheard'; item: Sold; session: string } | null;
}
export const useTill = create<Till>(() => ({ items: null, contact: '', seller: 'own', bought: [], why: null, busy: false, back: null }));
const set = (p: Partial<Till>) => useTill.setState(p);

type Said = Awaited<ReturnType<typeof askTill>>;
const WHY: Readonly<Record<string, Why>> = { shut: 'shut', slow: 'busy', busy: 'busy', sold: 'sold', signin: 'signin', late: 'late', stripe: 'stripe' };
/** Ask the till, with the buttons off meanwhile; null and a reason where it did not go. */
async function asking(what: () => Promise<Said>): Promise<Said | null> {
  set({ busy: true, why: null });
  try {
    const said = await what();
    if (said.status === 200) return said;
    set({ why: WHY[String(said.error)] ?? 'stripe' });
  } catch (err) { if (!(err instanceof Error && ['NotAllowedError', 'AbortError'].includes(err.name))) set({ why: 'offline' }); } finally { set({ busy: false }); }
  return null;
}
const mine = (said: Said) => { ownsNow((said.owns as string[] | undefined) ?? []); set({ bought: (said.bought as Bought[] | undefined) ?? [] }); };

export async function readSale() {
  const said = await asking(() => askTill('sale'));
  if (said) set({ items: said.items as OnSale[], contact: String(said.contact ?? ''), seller: said.seller === 'stripe' ? 'stripe' : 'own' });
}
/** What this hero has, asked after at Stripe's where a payment is still open: its line may have broken before the answer came. */
export async function readMine() { if (useKeptHero.getState().state === 'in') { const said = await asking(() => askTill('mine')); if (said) mine(said); } }

/** To Stripe's own page, by whoever says that they are 18 or over. The world is kept first: the page leaves it. */
export async function pay(item: Sold) {
  const s = useGameStore.getState(), said = await asking(() => askTill('buy', { item, adult: true, zh: s.locale === 'zh-CN' }));
  if (said?.owned) { await readMine(); return; }
  if (typeof said?.url !== 'string') return;
  set({ busy: true });
  if (s.gameStarted) s.saveActiveWorld(savePosition(s));
  location.assign(said.url);
}
/** A link for a grown-up to pay by, or null. */
export async function wishLink(item: Sold): Promise<string | null> {
  const said = await asking(() => askTill('wish', { item, name: readCard().name }));
  if (said?.owned) await readMine();
  return typeof said?.token === 'string' ? `${location.origin}/brand/gift.html${useGameStore.getState().locale === 'zh-CN' ? '?zh' : ''}#${said.token}` : null;
}
/** The money goes back, and the thing with it; never the hero. */
export async function giveBack(session: string): Promise<boolean> { const said = await asking(() => askTillSurely('refund', { session })); if (said) mine(said); return !!said; }

const AGAIN_MS = [0, 1500, 3000, 6000, 10_000];
/** Back from Stripe's page (`/?bought=`): the address is cleaned at once, so that a page that is opened again asks nothing, and the payment is asked after until the answer is known. */
export async function cameBack(session: string) {
  const item: Sold = 'founder';
  if (session === 'no') { set({ back: { state: 'no', item, session } }); return; }
  set({ back: { state: 'asking', item, session } });
  for (const wait of AGAIN_MS) {
    await new Promise((ok) => { setTimeout(ok, wait); });
    const said = await askTill('came', { session }).catch(() => null), state = said?.status === 200 ? said.state as Came : null;
    if (said?.status === 404) break; // no payment of this site's
    if (!state || state === 'open') continue;
    set({ back: { state, item: isSold(said!.item) ? said!.item : item, session } });
    await readMine();
    return;
  }
  set({ back: { state: 'unheard', item, session } });
}

/** A price as its own country writes it. Stripe counts in the smallest coin there is, which a yen has none of. */
export function priceOf({ amount, currency }: OnSale, locale: string): string {
  const f = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'symbol' }), small = f.resolvedOptions().maximumFractionDigits ?? 2;
  return f.format(amount / 10 ** small);
}
