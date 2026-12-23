import { it, expect } from 'vitest';
import { entityName } from './creatureName.ts';
import { t } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { NIGHT_STRINGS, mergeStrings } from '../night/nightStrings.js';

it('names what the blood moon brought, in the player\'s language', () => {
  mergeStrings(NIGHT_STRINGS); // they come with the night's chunk
  const all = (locale: string) => {
    useGameStore.setState({ locale });
    return [{}, { elite: 'ember' }, { elite: 'blood' }, { elite: 'bloodlord' }, { elite: 'blood', type: 'moss_brute' }].map((e) => entityName(t, { type: 'zombie', ...e }));
  };
  expect(all('en')).toEqual(['Husk', 'Husk', 'Blood Husk', 'Blood Lord', 'Blood Moss Brute']);
  expect(all('zh-CN')).toEqual(['尸傀', '尸傀', '血月尸傀', '血月领主', '血月苔藓蛮兽']);
  useGameStore.setState({ locale: 'en' });
});
