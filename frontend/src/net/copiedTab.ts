// copiedTab.ts: a tab that was copied carries the notes of the one it was copied from (sessionStorage), whose page may still be there: a page answers for
// what it noted, and whoever finds a note asks whose it is.
const TABS = 'crafty.doors';

export function answerForNote(...codes: (() => string | null)[]): () => void {
  if (typeof BroadcastChannel !== 'function') return () => {};
  const bell = new BroadcastChannel(TABS);
  bell.onmessage = ({ data }) => { for (const code of codes) { const mine = code(); if (mine && data === `whose ${mine}`) bell.postMessage(`mine ${mine}`); } };
  return () => bell.close();
}
/** Whether another page answers for any of these. */
export async function heldElsewhere(...codes: string[]): Promise<boolean> {
  if (typeof BroadcastChannel !== 'function') return false;
  const bell = new BroadcastChannel(TABS);
  const said = new Promise<boolean>((done) => { bell.onmessage = ({ data }) => { if (codes.some((code) => data === `mine ${code}`)) done(true); }; });
  for (const code of codes) bell.postMessage(`whose ${code}`);
  const held = await Promise.race([said, new Promise<boolean>((done) => { setTimeout(() => done(false), 300); })]);
  bell.close();
  return held;
}
