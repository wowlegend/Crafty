// ward.ts: what stands between a blow and the player besides their guard: a changed body's own hide, and Thirst's shield, which is what a
// heal gives over full health. The shield stands beside the vitals (the store's `powers`) and wears off.
import { useGameStore } from '../store/useGameStore.jsx';
import { worldNow } from '../game/worldClock.ts';
import { hide } from './form.ts';
import { me } from './runes/kit.ts';
import { show } from './stage.ts';
import { sound } from './weight.ts';

/** The most of it, as a share of the player's health, and how long it stands after the last drop. */
const MOST = 0.35, STANDS_MS = 14000;
export const ward = { hp: 0, until: 0 };
let told = 0;
/** Shown to the nearest five, so that the page is written seldom. */
function tell() {
  const n = ward.hp > 0 ? Math.max(5, Math.round(ward.hp / 5) * 5) : 0;
  if (n === told) return;
  told = n;
  const others = useGameStore.getState().powers.filter((p) => p.id !== 'shield');
  useGameStore.setState({ powers: n ? [...others, { id: 'shield', icon: 'shield' as const, label: String(n) }] : others });
}
/** Heals, and what is over full becomes the shield. */
export function drink(amount: number) {
  const s = useGameStore.getState(), over = amount - Math.max(0, s.maxHealth - s.playerHealth);
  s.healPlayer?.(amount);
  if (over <= 0) return;
  if (ward.hp <= 0) { const p = me(); if (p) { show('ring', 'steel', { x: p.x, y: p.y - 0.85, z: p.z }, 520, 1.8); sound('rune', p, 1.5, 20); } }
  ward.hp = Math.min(s.maxHealth * MOST, ward.hp + over * 1.5);
  ward.until = worldNow() + STANDS_MS;
  tell();
}
/** What is left of a wound of `damage` for the player's health. */
export function bears(damage: number): number {
  let left = Math.max(1, Math.round(damage * hide()));
  if (ward.hp <= 0) return left;
  const kept = Math.min(ward.hp, left), p = me();
  ward.hp -= kept; left -= kept;
  if (p) { show('burst', 'steel', { x: p.x, y: p.y + 0.3, z: p.z }, 260, 1.5); sound('parry', p, 0.9, 20); }
  tell();
  return left;
}
export function stepWard() { if (ward.hp > 0 && worldNow() > ward.until) { ward.hp = 0; tell(); } }
export function dropWard() { ward.hp = 0; tell(); }
