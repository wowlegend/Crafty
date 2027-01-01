# What a phone draws is as fine as its glass (2027-01-01)

On a slope in flower, a phone's picture was 985,000 triangles once it had settled, and 366,000 of them were blades and leaves; in a field by blossoming trees those alone were 549,000. Most were blades within a step and a half of the eye at 22 triangles each, and leaves of six to ten points at ten triangles each, each cut out point by point. Where `SMALL` (`render/small.ts`) holds:

- a blade by the eye has four rows and not six, and only within 1.2 metres (`sward/swardShaders.ts` `LODS`);
- a leaf has its own outline and its fold from eleven points on, and under that is three triangles with nothing cut out (`sward/leafShaders.ts` `WHOLE_PX`);
- boulders, bushes and logs throw their shadow with their far shape (`CoverProps.tsx`), since a point of a phone's sun map is as wide as what the near one has more.

Blades and leaves come to 256,000 on that slope and 346,000 in that field. Side by side at a phone's size the pictures are the same.

Everywhere: the walls of the terraced fields are a sixth of their triangles for whoever is past a stone's throw (`world/fieldWalls.ts` `far`), and the giant that walks round the valley a quarter from across it (`render/Wanderer.tsx` `DISTANT_M`). Its finer and its coarser bodies have the same stones now: the gold seams jumped to other places as it came nearer.
