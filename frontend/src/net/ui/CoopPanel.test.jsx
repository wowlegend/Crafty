// @vitest-environment jsdom
// What the friends' page says to somebody in a world open to all, and to whoever went home when that was shut.
import React from 'react';
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { CoopPanel } from './CoopPanel.tsx';
import { joinFromInvite } from '../boot.tsx';
import { useCoop } from '../session.ts';

const says = () => { render(<CoopPanel onClose={() => {}} />); return document.body.textContent; };
afterEach(() => { cleanup(); useCoop.setState({ role: 'solo', status: 'idle', open: false, problem: null }); });

it('alone in the open world, nobody is asked to share a code there is none of', () => {
  useCoop.setState({ role: 'guest', status: 'playing', open: true });
  expect(says()).toContain('You are in the open world');
  expect(document.body.textContent).not.toMatch(/Share the code|Up to three friends/);
});

it('a world that was shut is the open world\'s own word, and is forgotten at home', () => {
  useCoop.setState({ open: true, problem: 'closed' });
  expect(says()).toContain('The open world is closed just now.');
  cleanup();
  let screen = null;
  joinFromInvite({ render: (el) => { screen = el; } }, null, { play() {}, home() {} });
  screen.props.onHome();
  says();
  expect(document.querySelector('.friends-problem')).toBe(null);
});

it('a key for an AI agent is made at one press, with the words to give it, and is not offered where no agent may play', async () => {
  const asked = [];
  let there = 404;
  globalThis.fetch = async (url, init) => { if (init?.body) asked.push(JSON.parse(init.body)); return init?.method === 'POST' ? Response.json(asked.at(-1).make ? { key: 'crafty_ABC' } : { agent: false }) : new Response(null, { status: url.startsWith('/api/agent') ? there : 404 }); };
  says();
  await act(async () => {});
  expect(document.querySelector('[data-testid="send-agent"]')).toBe(null);
  cleanup();
  there = 405;
  says();
  await act(async () => {});
  const press = (id) => act(async () => { document.querySelector(`[data-testid="${id}"]`).click(); });
  await press('agent-make');
  expect(document.querySelector('[data-testid="agent-words"]').textContent).toMatch(/agents\.md.*\/api\/agent\?key=crafty_ABC$/);
  cleanup(); says(); await act(async () => {});
  expect(document.querySelector('[data-testid="agent-words"]'), 'it is there the next time').not.toBe(null);
  await press('agent-stop');
  expect([asked.at(-1), localStorage.getItem('crafty.agentKey')]).toEqual([{ stop: 'crafty_ABC' }, null]);
});
