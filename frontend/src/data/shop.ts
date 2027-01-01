// shop.ts: what is sold for money, read by the till (cloud/till.ts) and by the page (src/shop). Its price is not here: Stripe has it, under the
// lookup key that is the thing's own id, so that no price on the page differs from the one that is paid. Nothing sold makes anybody stronger.

/** What may be owned, each once. */
export const SOLD = ['founder'] as const;
export type Sold = (typeof SOLD)[number];
export const isSold = (v: unknown): v is Sold => (SOLD as readonly unknown[]).includes(v);

/** For so many days whoever paid has their money back at one press. */
export const BACK_DAYS = 30;
/** What a payment came to: still at Stripe's page, paid, given back or taken back, or never finished. */
export type Came = 'open' | 'paid' | 'back' | 'over';
/** One payment as its hero's page is told of it. `id` is Stripe's, and what a receipt is found by. */
export interface Bought { id: string; item: Sold; at: number; state: Came; /** Till when one press gives the money back. */ until?: number }
/** What the shop says of a thing it sells: in the currency's smallest part, as Stripe counts. */
export interface OnSale { item: Sold; amount: number; currency: string }
