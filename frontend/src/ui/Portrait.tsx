// Portrait.tsx: a creature, a monster or a hybrid as the Field Guide shows it, drawn from its own model (scripts/art/portraits). One not yet
// met is only its shadow.
const PORTRAITS = import.meta.glob<string>('./creatures/*.webp', { query: '?url', import: 'default', eager: true });

export function Portrait({ id, shadow = false, size }: { id: string; shadow?: boolean; size: number }) {
  return <img src={PORTRAITS[`./creatures/${id}.webp`]} width={size} height={size} alt="" draggable={false} className={shadow ? 'brightness-0 opacity-40' : undefined} />;
}
