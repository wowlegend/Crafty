// coopFlag.js — whether this page can play with friends: `?coop` or an invite's `?join=CODE`, until two players have
// played a whole evening over home networks. Then the flag goes and this file with it.
const query = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const JOIN_CODE = query.get('join');
export const COOP = JOIN_CODE !== null || query.has('coop');
