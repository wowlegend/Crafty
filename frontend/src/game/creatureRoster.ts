// creatureRoster.ts: wave one of Crafty's own creatures: who each is and its Field Guide text. Its body is
// render/models/creature-<id>.glb (scripts/art/sculpt/cast/<id>.py), its portrait ui/creatures/<id>.webp. Designed fresh for
// Crafty: no creature copies another game's characters or names. size: the body's width, its height over the mob's origin (0.6 m
// above its feet) and its length, in metres, as its model stands.
import type { Element } from '../store/gameState.ts';
import type { Triple } from '../types/place.ts';
import type { CreatureId } from './creatureIds.ts';

interface Look {
  readonly id: CreatureId;
  readonly size: Triple;
  /** The colour it is known by where no body is drawn, on the map or in a list. */
  readonly colour: string;
  readonly name: string;
  readonly el: Element;
  readonly starter?: boolean;
  /** It hovers. */
  readonly float?: boolean;
  readonly blurb: string;
  readonly role: string;
}
/** What it is in its line: the first, second or last of three, or a legendary, which stands alone. */
export type CreatureDef = Look & (
  | { readonly stage: 1 | 2 | 3; readonly line: `${'Ember' | 'Brazier' | 'Geode' | 'Lynx' | 'Coil' | 'Bell' | 'Rune' | 'Vault'} line`; readonly legend?: undefined; readonly title?: undefined }
  | { readonly stage: 0; readonly line: 'Legendary'; readonly legend: true; readonly title: string }
);

export const CREATURE_DEFS: readonly CreatureDef[] = [
// ---------- FIRE: ember line (starter)
{id:'scorchnewt',size:[0.69,0.3,1],colour:'#E8452A',name:'Scorchnewt',el:'fire',line:'Ember line',stage:1,starter:true,
 blurb:'A small newt whose stony back still glows from the lava field it hatched in. It naps on warm rocks and squeaks sparks when startled.',
 role:'Skirmisher: quick bites that leave a burn'},
{id:'slagrunner',size:[0.66,0.3,1.55],colour:'#E8452A',name:'Slagrunner',el:'fire',line:'Ember line',stage:2,
 blurb:'Its back plates crack open as it runs, venting heat in a shimmering trail. Packs of them sprint across cooling lava flows at dusk.',
 role:'Runner: dashes through enemies, leaving a burning trail'},
{id:'calderox',size:[1.48,1.14,2.65],colour:'#E8452A',name:'Calderox',el:'fire',line:'Ember line',stage:3,
 blurb:'A walking furnace. Two vents on its back roar whenever it charges, and its footprints smoulder for an hour.',
 role:'Bruiser: a burning charge that knocks foes back'},
// ---------- FIRE: brazier line
{id:'coalkid',size:[0.85,0.36,1.05],colour:'#F2E9DC',name:'Coalkid',el:'fire',line:'Brazier line',stage:1,
 blurb:'A lamb with snow-white wool and two horn buds that glow like coals. Herders say a Coalkid in the fold keeps the whole flock warm.',
 role:'Support: warms you and the squad for a small heal'},
{id:'braziram',size:[0.9,0.7,1.63],colour:'#F2E9DC',name:'Braziram',el:'fire',line:'Brazier line',stage:2,
 blurb:'Its curling horns grew into iron-dark braziers, and it keeps a coal burning in each one. It headbutts to settle every argument.',
 role:'Bruiser: a horn ram that sets the target alight'},
{id:'pyrehorn',size:[1.52,1.73,2.36],colour:'#F2E9DC',name:'Pyrehorn',el:'fire',line:'Brazier line',stage:3,
 blurb:'Flames stand in the bowls of its great horns. Herds follow the oldest Pyrehorn through winter by the light it carries.',
 role:'Guardian: a burning aura that scorches every foe that comes close'},
// ---------- ICE: geode line (starter)
{id:'rimelet',size:[0.69,0.3,1.05],colour:'#5FD0CC',name:'Rimelet',el:'ice',line:'Geode line',stage:1,starter:true,
 blurb:'A tiny tortoise whose shell grows ice crystals the way trees grow buds. It hums when it is happy, and the crystals chime along.',
 role:'Tank: a cold shell that chills every foe close by'},
{id:'shardshell',size:[1.07,0.57,1.57],colour:'#5FD0CC',name:'Shardshell',el:'ice',line:'Geode line',stage:2,
 blurb:'Every winter it adds a new spire. A Shardshell\'s age can be counted in crystals, like the rings of a tree.',
 role:'Tank: a crystal guard that slows the foes around it'},
{id:'geodolith',size:[1.7,1.75,2.46],colour:'#5FD0CC',name:'Geodolith',el:'ice',line:'Geode line',stage:3,
 blurb:'An old Geodolith is half creature, half hill. Travellers have camped on one for a night without knowing.',
 role:'Fortress: a crystal ward that holds back every foe near you'},
// ---------- ICE: lynx line
{id:'frostkit',size:[0.49,0.39,0.98],colour:'#9CC4F0',name:'Frostkit',el:'ice',line:'Lynx line',stage:1,
 blurb:'A fluffy kit with icicle tufts on its ears. It pounces on snowflakes and misses most of them.',
 role:'Skirmisher: fast pounces that slow the target'},
{id:'rimelynx',size:[0.62,0.91,1.64],colour:'#9CC4F0',name:'Rimelynx',el:'ice',line:'Lynx line',stage:2,
 blurb:'Silent on snow, it hunts by the sound of frost forming. The tufts on its ears pick up the faintest crackle.',
 role:'Hunter: finds weakened foes and freezes them in place'},
{id:'glacimane',size:[1.63,1.64,2.38],colour:'#9CC4F0',name:'Glacimane',el:'ice',line:'Lynx line',stage:3,
 blurb:'A mane of ice shards rings its neck and rattles when it growls. Mountain villages carve its face above their doors.',
 role:'Hunter: a roar that freezes everything close by'},
// ---------- LIGHTNING: coil line (starter)
{id:'coilet',size:[0.53,0.3,1],colour:'#3D5FE0',name:'Coilet',el:'lightning',line:'Coil line',stage:1,starter:true,
 blurb:'A snail that wound its shell from copper. It sips static from the air before storms, and its feelers spark when you pet it.',
 role:'Caster: a short arc that jumps between two foes'},
{id:'spindyn',size:[0.65,0.68,1.51],colour:'#3D5FE0',name:'Spindyn',el:'lightning',line:'Coil line',stage:2,
 blurb:'Its coil spins as it slides, building charge. Leave one alone overnight and it will light a lantern by morning.',
 role:'Caster: chains lightning through a small crowd'},
{id:'dynamollusk',size:[1.07,2.05,1.94],colour:'#3D5FE0',name:'Dynamollusk',el:'lightning',line:'Coil line',stage:3,
 blurb:'A slow, patient giant with a tower of coils on its back. When it is full, lightning arcs from the tip to the nearest enemy.',
 role:'Artillery: calls bolts down on distant foes'},
// ---------- LIGHTNING: bell line
{id:'nimbell',size:[0.69,0.91,0.52],colour:'#A98BE8',name:'Nimbell',el:'lightning',line:'Bell line',stage:1,float:true,
 blurb:'A little cloud with a bell-shaped body underneath. It drifts after travellers and rings when weather is coming.',
 role:'Support: a ringing chime that stuns foes nearby for a moment'},
{id:'stormbell',size:[1.62,1.37,0.74],colour:'#A98BE8',name:'Stormbell',el:'lightning',line:'Bell line',stage:2,float:true,
 blurb:'Its cloud darkens as it charges. The tips of its tendrils sting with a jolt that numbs for a moment.',
 role:'Controller: stings that stun a foe briefly'},
{id:'tempestine',size:[2.47,2.28,1.6],colour:'#A98BE8',name:'Tempestine',el:'lightning',line:'Bell line',stage:3,float:true,
 blurb:'A walking thunderhead. Its tendrils drag lightning along the ground, and the air smells of rain wherever it goes.',
 role:'Artillery: a storm that strikes the area around it'},
// ---------- ARCANE: rune hare line (starter)
{id:'runekit',size:[0.47,0.44,0.71],colour:'#8A63E0',name:'Runekit',el:'arcane',line:'Rune line',stage:1,starter:true,
 blurb:'Two crystal buds poke through its fur, and they glow when it dreams. It can hop a short way without touching the ground.',
 role:'Skirmisher: blinks behind a foe to strike'},
{id:'jackalumen',size:[0.72,0.93,1.02],colour:'#8A63E0',name:'Jackalumen',el:'arcane',line:'Rune line',stage:2,
 blurb:'Its crystal antlers hold old spells like a jar holds light. A rune flickers on its flank just before it blinks away.',
 role:'Skirmisher: blinks between foes, striking each'},
{id:'astralope',size:[1.32,1.82,2.17],colour:'#8A63E0',name:'Astralope',el:'arcane',line:'Rune line',stage:3,
 blurb:'Runes orbit its great crystal antlers. Scholars follow Astralope herds to read the spells left in their trails.',
 role:'Caster: rains rune bolts on everything in sight'},
// ---------- ARCANE: vault line
{id:'coffret',size:[0.77,0.3,0.82],colour:'#C98A35',name:'Coffret',el:'arcane',line:'Vault line',stage:1,
 blurb:'A small chest that sat in a ruin long enough to wake up. It peeks out from under its lid and hoards shiny things.',
 role:'Collector: fetches dropped loot to you'},
{id:'lockjaw',size:[1.15,0.84,1.02],colour:'#C98A35',name:'Lockjaw',el:'arcane',line:'Vault line',stage:2,
 blurb:'It sits very still among real chests and waits. If you open it, it opens you back.',
 role:'Ambusher: a heavy bite that roots the target'},
{id:'vaultmaw',size:[2.45,1.81,1.84],colour:'#C98A35',name:'Vaultmaw',el:'arcane',line:'Vault line',stage:3,
 blurb:'An iron vault that grew legs and an appetite. Beat one and, the story goes, it spills a hoard of loot.',
 role:'Bruiser: a crushing gulp that holds a foe fast'},
// ---------- LEGENDARIES
{id:'ashwhale',size:[3.16,2.45,4.37],colour:'#5B4A9C',name:'Ashwhale',title:'the Smoulder Leviathan',el:'fire',line:'Legendary',stage:0,legend:true,float:true,
 blurb:'A whale of ash and ember that swims through the sky over the fire lands. Sightings come with a rain of warm cinders.',
 role:'Legendary companion: cinder rain over the battlefield'},
{id:'aurorel',size:[2.49,3.27,2.72],colour:'#CFE6F5',name:'Aurorel',title:'the Boreal Elk',el:'ice',line:'Legendary',stage:0,legend:true,
 blurb:'Its antlers catch the aurora and hold it. Where it walks, frost blooms into crystal flowers.',
 role:'Legendary companion: a frost field that slows foes and heals you and the squad'},
{id:'thunderstilt',size:[1.22,3.36,2.83],colour:'#4A78E0',name:'Thunderstilt',title:'the Storm Heron',el:'lightning',line:'Legendary',stage:0,legend:true,
 blurb:'It wades through storm clouds on copper legs and spears lightning with its beak.',
 role:'Legendary companion: a lightning spear that pierces a line of foes'},
{id:'orrery',size:[3.29,4.14,1.85],colour:'#4B3FC8',name:'Orrery',title:'the Star Loom',el:'arcane',line:'Legendary',stage:0,legend:true,float:true,
 blurb:'A living clockwork of rings and stars. It turns slowly, and some say it is still building the night sky.',
 role:'Legendary companion: slows time around foes'},
];
