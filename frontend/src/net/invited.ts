// invited.js — the code of the friend's world this page was opened to join (`?join=CODE`), or null.
export const invitedTo = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('join');
