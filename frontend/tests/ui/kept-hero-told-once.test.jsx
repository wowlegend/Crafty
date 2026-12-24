// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { whenLoaded } from '../_support/whenLoaded.js';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('a passkey that was cancelled is not told of again each time the Worlds page opens', async () => {
  vi.stubGlobal('PublicKeyCredential', Object.assign(() => {}, { parseCreationOptionsFromJSON: (o) => o, parseRequestOptionsFromJSON: (o) => o }));
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get: async () => null, create: async () => null } });
  vi.stubGlobal('fetch', async (_, { body }) => Response.json(JSON.parse(body).op === 'about' ? { signedIn: false } : { ask: 'q', options: {} }));
  const { WorldManager } = await import('../../src/ui/menu/WorldManager.tsx');
  let ui = render(<WorldManager onClose={() => {}} />);
  await whenLoaded(() => ui.queryByTestId('hero-have'));
  expect(ui.getByRole('status').textContent, 'nothing is said at first').toBe('');
  fireEvent.click(ui.getByTestId('hero-have'));
  await whenLoaded(() => ui.getByRole('status').textContent); // said once
  ui.unmount();
  ui = render(<WorldManager onClose={() => {}} />); // some minutes later
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(ui.getByRole('status').textContent).toBe('');
});
