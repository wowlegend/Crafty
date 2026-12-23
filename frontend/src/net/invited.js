// invited.js — the code of the friend's world this page was opened to join (`?join=CODE`), or null.
const query = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
export const invitedTo = query?.get('join') ?? null;
/** Whether the menus offer playing with friends: with `?coop`, until two machines on two networks have met on the live site. */
export const offered = invitedTo !== null || !!query?.has('coop');
