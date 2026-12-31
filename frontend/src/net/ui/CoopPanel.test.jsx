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
  expect(document.body.textContent).not.toMatch(/Share the code|Up to four friends/);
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

it('whoever started a village has its link and its copies in hand, and a friend in it has not', () => {
  const at = Date.UTC(2026, 11, 30, 9), friends = [{ id: 0, here: true, level: 1, colour: 0, name: [1, 1] }, { id: 3, here: true, level: 4, colour: 2, name: [2, 3] }];
  useCoop.setState({ role: 'guest', status: 'playing', open: true, link: 'https://x.test/?open=own-CDFHJKMNPQRT', friends, started: { copies: [[at, 1500]] } });
  says();
  for (const id of ['coop-village-link', 'coop-village-back', 'coop-report']) expect(document.querySelector(`[data-testid="${id}"]`), id).not.toBe(null);
  expect(document.querySelector('[data-testid="coop-village-back"]').textContent).toMatch(/Dec 30.*1,500 blocks/);
  act(() => { document.querySelectorAll('[data-testid="coop-report"]')[1].click(); });
  expect(document.body.textContent).toContain('For good? The village gets a new link then.');
  cleanup();
  useCoop.setState({ started: null });
  says();
  for (const id of ['coop-village-link', 'coop-village-back', 'coop-report']) expect(document.querySelector(`[data-testid="${id}"]`), id).toBe(null);
  useCoop.setState({ link: null, friends: [], started: null });
});

it('asks about the hour that was pressed, though another copy is made meanwhile', async () => {
  const at = Date.UTC(2026, 11, 30, 9), HOUR = 3_600_000, said = () => document.querySelector('[data-testid="coop-village-back-yes"]').previousSibling.textContent;
  useCoop.setState({ role: 'guest', status: 'playing', open: true, link: 'https://x.test/?open=own-CDFHJKMNPQRT', friends: [], started: { copies: [[at, 1500], [at - 72 * HOUR, 900]] } });
  says();
  act(() => { document.querySelectorAll('[data-testid="coop-village-back"]')[1].click(); });
  expect(said()).toMatch(/Dec 27/);
  act(() => { useCoop.setState({ started: { copies: [[at + HOUR, 2000], [at, 1500], [at - 72 * HOUR, 900]] } }); });
  expect(said()).toMatch(/Dec 27/);
  cleanup();
  useCoop.setState({ link: null, started: null });
});
