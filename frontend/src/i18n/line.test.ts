import { expect, it } from 'vitest';
import { t } from './i18n.ts';

// `npm run types` is what fails here: the day a table loses the names of its keys, `Line` is any string again and every
// wrong key in the game goes unsaid.
it('a key no table holds does not compile', () => {
  // @ts-expect-error no such line
  expect(t('no.such.key')).toBe('no.such.key');
  // @ts-expect-error a mission with no name
  expect(t('mission.nowhere.title')).toBe('mission.nowhere.title');
  expect(t('ui.resume')).toBe('Resume');
});
