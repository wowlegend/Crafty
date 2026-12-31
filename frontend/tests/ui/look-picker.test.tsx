// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AS_THEY_CAME, useOwnLook } from '../../src/game/looks.ts';
import { LookPicker } from '../../src/ui/menu/LookPicker.tsx';

afterEach(() => { cleanup(); useOwnLook.setState({ look: AS_THEY_CAME }); });

it('a colour pressed is on the hero, is marked, and the first puts them back as they came', () => {
  render(<LookPicker />);
  const hair = () => [...screen.getByRole('group', { name: 'look.hair' }).querySelectorAll('button')];
  fireEvent.click(hair()[3]!);
  expect(useOwnLook.getState().look).toEqual({ ...AS_THEY_CAME, hair: 3 });
  expect(hair().map((b) => b.getAttribute('aria-pressed')).indexOf('true')).toBe(3);
  fireEvent.click(hair()[0]!);
  expect(useOwnLook.getState().look).toEqual(AS_THEY_CAME);
});
