// signs.ts: the sign of each nature, drawn on a grid of 24, and the colour it is known by: in the fire, over the lord's head, on its stone, on its
// name and in the Journal, so that a child knows it again.
import type { Nature } from './rules.ts';

export const SIGNS: Readonly<Record<Nature, { readonly d: string; readonly colour: string }>> = {
  unburnt: { colour: '#FF8A3C', d: 'M12.6 1.5c.4 3.6 2.2 5 3.7 6.9.3-1 .2-2 0-2.9 2.7 2.3 4.2 5.4 4.2 8.5a8.5 8.5 0 0 1-17 0c0-2.9 1.3-5.2 3.2-7 .1 1.5.6 2.6 1.5 3.3C8.3 6.8 9.5 3.5 12.6 1.5zM12 12.3c-1.8 1.7-3 3-3 4.9a3 3 0 0 0 6 0c0-1.9-1.2-3.2-3-4.9z' },
  mirrored: { colour: '#A9ECFF', d: 'M12 1 20 8v8l-8 7-8-7V8zM11 5.2 6.2 9.3v5.2L11 10.4zM13 5.2v13.6l4.8-4.1V9.3z' },
  stone: { colour: '#D9BE8C', d: 'M3 3h8v5H3zM13 3h8v5h-8zM3 10h4v5H3zM9 10h6v5H9zM17 10h4v5h-4zM5 17h6v4H7zM13 17h6l-2 4h-4z' },
  many: { colour: '#D98BFF', d: 'M12 2a4.3 4.3 0 1 1 0 8.6A4.3 4.3 0 0 1 12 2zM6 12.5a4.3 4.3 0 1 1 0 8.6 4.3 4.3 0 0 1 0-8.6zM18 12.5a4.3 4.3 0 1 1 0 8.6 4.3 4.3 0 0 1 0-8.6z' },
  thirsting: { colour: '#5CC4FF', d: 'M12 1.5c3 4.5 7 8 7 13a7 7 0 0 1-14 0c0-5 4-8.5 7-13zM8 14.5c0 2.4 1.5 4 3.5 4.3v-2c-1-.2-1.7-1-1.7-2.3z' },
  tethered: { colour: '#A98BFF', d: 'M10.5 1h3v2.5h3V6h-9V3.5h3zM7 7.5h10l1.5 11h-13zM12 9.5c-1.5 1.7-2.3 2.7-2.3 4a2.3 2.3 0 0 0 4.6 0c0-1.3-.8-2.3-2.3-4zM5 20h14v3H5z' },
  digging: { colour: '#F0A254', d: 'M12 1l5 6h-3.2v5.5h-3.6V7H7zM1.5 14.5l5 1.5L12 14.5 17.5 16l5-1.5-1 3.5L12 20l-9.5-2zM3.5 20l8.5 1.8L20.5 20l-1 3h-15z' },
  veiled: { colour: '#8CF0D4', d: 'M1 12c3-4.7 6.7-7 11-7s8 2.3 11 7c-1 1.5-2 2.8-3.2 3.8l1.9 2.6-1.8 1.3-2-2.7c-.8.4-1.6.7-2.5.9l.6 3.2-2.2.4-.6-3.3h-2.4l-.6 3.3-2.2-.4.6-3.2c-.9-.2-1.7-.5-2.5-.9l-2 2.7-1.8-1.3 1.9-2.6C3 14.8 2 13.5 1 12zm7.5-.5a3.5 3.5 0 0 0 7 0z' },
  thieving: { colour: '#FF6FB0', d: 'M9 2h2.6v8h1V1h2.6v9h1V3h2.6v11.5l1.5-3 2 1-3.2 7.5c-.8 1.9-2.3 3-4.6 3h-3C8.5 23 7 21 7 18V6h2z' },
  twice: { colour: '#FFF1B8', d: 'M12 2.5 16.5 9H13.5v5h-3V9H7.5zM4 9.5a9 9 0 1 0 16 0l-2.3 1.3a6.3 6.3 0 1 1-11.4 0z' },
};
