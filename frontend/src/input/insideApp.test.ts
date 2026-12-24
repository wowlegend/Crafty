import { expect, it } from 'vitest';
import { insideApp, outOf } from './insideApp.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 10';
it('a page inside another app is told from one in a browser', () => {
  const at = (userAgent: string, more = {}) => insideApp({ userAgent, ...more });
  expect(at(`${IPHONE} Version/26.3 Mobile/15E148 Safari/604.1`)).toBe(null);
  expect(at(`${IPHONE} CriOS/144.0.7559.53 Mobile/15E148 Safari/604.1`), 'Chrome on an iPhone').toBe(null);
  expect(at(`${IPHONE} Mobile/15E148`), 'an app that says nothing of itself').toBe('ios');
  expect(at(`${IPHONE} Mobile/15E148`, { standalone: true }), 'the icon on the home screen').toBe(null);
  expect(at(`${IPHONE} GSA/400.0.1 Mobile/15E148 Safari/604.1`)).toBe('ios');
  expect(at('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Safari/605.1.15', { maxTouchPoints: 5 }), 'Safari on an iPad').toBe(null);
  expect(at('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'), 'on a Mac it is nothing of ours').toBe(null);
  expect(at(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36`)).toBe(null);
  expect(at(`${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/144.0.0.0 Mobile Safari/537.36`)).toBe('android');
});

it('the way out keeps the worlds that the address carries', () => {
  expect(outOf('ios', 'https://a.b/#c1.xyz')).toBe('x-safari-https://a.b/#c1.xyz');
  expect(outOf('android', 'https://a.b/#c1.xyz')).toBe('intent://a.b/#c1.xyz#Intent;scheme=https;end');
});
