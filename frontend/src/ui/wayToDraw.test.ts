import { expect, it } from 'vitest';
import { inChrome, wayToDraw } from './wayToDraw.ts';

const at = (userAgent: string, maxTouchPoints = 5) => wayToDraw({ userAgent, maxTouchPoints });

it('says what would draw the game here: the Chrome beside an app\'s own browser, a newer iPhone system, or a newer browser', () => {
  expect(at('Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/146.0 Mobile Safari/537.36 Instagram 400.0')).toBe('chrome');
  expect(at('Mozilla/5.0 (Android 16; Mobile; rv:147.0) Gecko/147.0 Firefox/147.0')).toBe('chrome');
  expect(at('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36'), 'Chrome itself').toBe('newer');
  expect(at('Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1')).toBe('ios');
  expect([at('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15'), at('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15', 0)], 'an iPad, and a Mac').toEqual(['ios', 'newer']);
});

it('Chrome opens the same page, with the friend\'s invitation in it', () => {
  expect(inChrome('https://x.test/?join=ABCDEF')).toBe('intent://x.test/?join=ABCDEF#Intent;scheme=https;package=com.android.chrome;end');
});
