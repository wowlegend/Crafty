// countWords.ts: what is counted of play, a word for each (utils/counts.ts says it, cloud/tally.ts adds it up).

/** `opened`: once a day each browser. The rest once in a browser's life, by those whose first day was counted: `new` that day; the world was `drawn`, or there was
 *  `nocard` to draw it with; `played`, the first `blow` that felled something, `ten` minutes, the first `dawn`, the first `lord` felled; a `link` made, `came` by one, an `open` world; the
 *  founder's pack was `shown` them, looked at in the `shop` with its price, and `bought`; and back on the first, the seventh and the thirtieth day after. */
export const WORDS = ['opened', 'new', 'drawn', 'nocard', 'played', 'blow', 'ten', 'dawn', 'lord', 'link', 'came', 'open', 'shown', 'shop', 'bought', 'day1', 'day7', 'day30'] as const;
export type Word = (typeof WORDS)[number];
