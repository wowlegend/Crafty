// heroFaces.ts: the heroes' faces, for whoever shows them to be chosen from (HeroPicker.tsx, net/ui/JoinScreen.tsx).
export const FACES = import.meta.glob<string>('../heroes/*.webp', { query: '?url', import: 'default', eager: true });
