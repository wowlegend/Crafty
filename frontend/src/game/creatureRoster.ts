// creatureRoster.ts — wave one of Crafty's own creature roster: every creature's look as voxel boxes, with its palette
// and its Field Guide text. Pure data, shared by the renderer (render/creatureGeometry.js) and the rules
// (game/creatures.js). Designed fresh for Crafty: no creature copies another game's characters or names.
//
// A part is a box: p its centre, s its size, r its Euler rotation (XYZ, radians), c a palette key. Feet stand at y = 0,
// the face looks down +Z, and one model unit is drawn at the creature's own scale (game/creatures.js). Keys g, G, h, v
// and w glow (unlit, no outline); the rest are toon-shaded. A part with `kids` is a group posed at p and r whose kids
// turn about its Y axis at `spin` radians a second.

import type { Element } from '../store/gameState.ts';
import type { Triple } from '../types/place.ts';
import type { CreatureId } from './creatureIds.ts';

/** The palette keys that glow; `w`, the light in an eye, is white where a palette gives it no colour. */
export type GlowKey = 'g' | 'G' | 'h' | 'v' | 'w';
export type PaletteKey = GlowKey | 'a' | 'b' | 'c' | 'd' | 'e' | 'j' | 'k' | 'm' | 'p' | 's' | 't' | 'w2';
export type Palette = Readonly<Partial<Record<PaletteKey, string>>>;
export interface Box { readonly p: Triple; readonly s: Triple; readonly c: PaletteKey; readonly r: Triple; readonly kids?: undefined }
export interface SpinGroup { readonly p: Triple; readonly r: Triple; readonly spin: number; readonly kids: readonly Box[] }

interface Look {
  readonly id: CreatureId;
  readonly name: string;
  readonly el: Element;
  readonly starter?: boolean;
  /** It hovers. */
  readonly float?: boolean;
  readonly pal: Palette & { readonly a: string };
  readonly blurb: string;
  readonly found: string;
  readonly role: string;
  readonly evo: string;
  readonly parts: readonly (Box | SpinGroup)[];
}
/** What it is in its line: the first, second or last of three, or a legendary, which stands alone. */
export type CreatureDef = Look & (
  | { readonly stage: 1 | 2 | 3; readonly line: `${'Ember' | 'Brazier' | 'Geode' | 'Lynx' | 'Coil' | 'Bell' | 'Rune' | 'Vault'} line`; readonly legend?: undefined; readonly title?: undefined }
  | { readonly stage: 0; readonly line: 'Legendary'; readonly legend: true; readonly title: string }
);

const b=(x:number,y:number,z:number,w:number,h:number,d:number,c:PaletteKey,rx=0,ry=0,rz=0):Box=>({p:[x,y,z],s:[w,h,d],c,r:[rx,ry,rz]});
const m=(x:number,y:number,z:number,w:number,h:number,d:number,c:PaletteKey,rx=0,ry=0,rz=0)=>[b(x,y,z,w,h,d,c,rx,ry,rz),b(-x,y,z,w,h,d,c,rx,-ry,-rz)];
const eyes=(x:number,y:number,z:number,s:number,c:PaletteKey='e')=>[...m(x,y,z,s,s*1.1,.02,c),...m(x+s*.18,y+s*.24,z+.006,s*.34,s*.34,.02,'w')];
const ring=(r:number,t:number,c:PaletteKey)=>[b(0,0,r,2*r+t,t,t,c),b(0,0,-r,2*r+t,t,t,c),b(r,0,0,t,t,2*r+t,c),b(-r,0,0,t,t,2*r+t,c)];
// A seeded roll, so a model scattered from it is the same on every load.
let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
const spires=(n:number,cx:number,cy:number,cz:number,rx:number,rz:number,hMin:number,hVar:number,w:number,tilt:number,c:PaletteKey='g')=>{const o:Box[]=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2+.3,h=hMin+hVar*((i*37)%5)/4;o.push(b(cx+Math.cos(a)*rx,cy+h/2,cz+Math.sin(a)*rz,w,h,w,c,tilt*Math.sin(a),.6,-tilt*Math.cos(a)));}return o;};

export const CREATURE_DEFS: readonly CreatureDef[] = [
// ---------- FIRE: ember line (starter)
{id:'scorchnewt',name:'Scorchnewt',el:'fire',line:'Ember line',stage:1,starter:true,
 pal:{a:'#3c3640',b:'#66595f',d:'#221d24',g:'#ff7a30',e:'#ffcf4a'},
 blurb:'A small newt whose stony back still glows from the lava field it hatched in. It naps on warm rocks and squeaks sparks when startled.',
 found:'Fire zones, at the rims of lava pools',role:'Skirmisher: quick bites that leave a burn',evo:'Evolves after 10 victories in your squad',
 parts:[b(0,.2,0,.44,.2,.72,'a'),b(0,.12,0,.4,.06,.66,'b'),b(0,.22,.48,.38,.18,.3,'a'),b(0,.18,.67,.3,.12,.1,'a'),...m(.13,.33,.5,.12,.1,.12,'a'),...eyes(.13,.34,.565,.07),
  ...m(.27,.08,.22,.16,.12,.12,'a',0,0,.2),...m(.27,.08,-.22,.16,.12,.12,'a',0,0,.2),b(0,.17,-.5,.22,.14,.36,'a'),b(0,.12,-.8,.12,.09,.3,'a',.1),
  b(0,.305,.12,.06,.02,.3,'g'),...m(.12,.305,-.1,.05,.02,.22,'g',0,.3,0),b(0,.305,-.4,.05,.02,.14,'g')]},
{id:'slagrunner',name:'Slagrunner',el:'fire',line:'Ember line',stage:2,
 pal:{a:'#3c3640',b:'#66595f',d:'#221d24',p:'#2a2329',g:'#ff7a30',e:'#ffcf4a'},
 blurb:'Its back plates crack open as it runs, venting heat in a shimmering trail. Packs of them sprint across cooling lava flows at dusk.',
 found:'Fire zones, on cooled lava',role:'Runner: dashes through enemies, leaving a burning trail',evo:'Evolves after 25 victories',
 parts:[b(0,.5,0,.6,.36,1.1,'a'),b(0,.33,0,.54,.06,1,'b'),b(0,.58,.72,.46,.28,.42,'a'),b(0,.46,.86,.4,.1,.3,'d'),b(0,.56,.98,.36,.2,.16,'a'),...m(.17,.75,.74,.14,.12,.14,'a'),...eyes(.17,.76,.815,.09),
  ...m(.36,.22,.36,.18,.44,.18,'a',0,0,.15),...m(.36,.22,-.36,.18,.44,.18,'a',0,0,.15),...m(.42,.04,.42,.24,.08,.26,'d'),...m(.42,.04,-.3,.24,.08,.26,'d'),
  b(0,.48,-.78,.3,.24,.5,'a',-.15),b(0,.36,-1.18,.18,.16,.44,'a',-.25),b(0,.26,-1.5,.1,.1,.3,'a',-.3),
  b(0,.74,.25,.42,.1,.28,'p',.15),b(0,.75,-.08,.46,.1,.3,'p'),b(0,.72,-.4,.4,.1,.26,'p',-.1),b(0,.72,.09,.44,.06,.05,'g'),b(0,.72,-.24,.44,.06,.05,'g'),...m(.305,.5,.1,.02,.18,.06,'g'),...m(.305,.48,-.25,.02,.14,.06,'g')]},
{id:'calderox',name:'Calderox',el:'fire',line:'Ember line',stage:3,
 pal:{a:'#3c3640',b:'#66595f',d:'#221d24',p:'#2a2329',g:'#ff7a30',e:'#ffcf4a'},
 blurb:'A walking furnace. Two vents on its back roar whenever it charges, and its footprints smoulder for an hour.',
 found:'Deep in fire zones, rare',role:'Bruiser: a burning charge that knocks foes back',evo:'Final stage',
 parts:[b(0,.95,0,1.2,.8,1.9,'a'),b(0,.58,0,1.1,.1,1.8,'b'),b(0,1,1.18,.8,.55,.65,'a'),b(0,1.3,1.22,.86,.14,.5,'p'),b(0,.74,1.3,.7,.2,.55,'d'),b(0,1,1.55,.6,.38,.2,'a'),
  ...m(.35,1.45,1.05,.1,.28,.12,'p',-.5,0,.3),...m(.3,1.14,1.525,.14,.09,.06,'g'),
  ...m(.55,.38,.6,.34,.76,.36,'a'),...m(.55,.38,-.6,.34,.76,.36,'a'),...m(.6,.06,.74,.42,.12,.4,'d'),...m(.6,.06,-.5,.42,.12,.4,'d'),
  b(0,.95,-1.2,.5,.4,.8,'a',-.2),b(0,.7,-1.75,.32,.28,.6,'a',-.35),b(0,.45,-2.2,.18,.16,.4,'a',-.45),
  b(0,1.42,.45,1,.18,.5,'p'),b(0,1.44,-.1,1.05,.2,.55,'p'),b(0,1.4,-.62,.95,.18,.45,'p'),b(0,1.4,.18,1.02,.12,.05,'g'),b(0,1.4,-.37,1.02,.12,.05,'g'),
  ...m(.28,1.7,-.1,.2,.36,.2,'p'),...m(.28,1.89,-.1,.14,.04,.14,'g'),...m(.605,.95,.3,.02,.4,.06,'g'),...m(.605,.9,-.4,.02,.3,.06,'g')]},
// ---------- FIRE: brazier line
{id:'coalkid',name:'Coalkid',el:'fire',line:'Brazier line',stage:1,
 pal:{a:'#9a918b',b:'#cfc6be',d:'#2c2523',g:'#ff8a3a',e:'#ffd38a'},
 blurb:'A lamb with ash-grey wool and two horn buds that glow like coals. Herders say a Coalkid in the fold keeps the whole flock warm.',
 found:'Grassland at the edge of fire zones',role:'Support: warms you and the squad for a small heal',evo:'Evolves after 10 victories',
 parts:[b(0,.4,0,.5,.36,.6,'a'),b(0,.6,.05,.42,.08,.48,'b'),...m(.15,.13,.18,.1,.26,.1,'d'),...m(.15,.13,-.18,.1,.26,.1,'d'),b(0,.52,.38,.3,.3,.28,'d'),b(0,.69,.36,.32,.08,.24,'b'),
  ...m(.2,.56,.34,.14,.06,.08,'d',0,0,-.4),...m(.1,.75,.42,.07,.08,.07,'d'),...m(.1,.81,.42,.05,.04,.05,'g'),...eyes(.08,.55,.525,.07),b(0,.46,-.33,.12,.12,.1,'b')]},
{id:'braziram',name:'Braziram',el:'fire',line:'Brazier line',stage:2,
 pal:{a:'#9a918b',b:'#cfc6be',d:'#2c2523',k:'#5a4a3e',g:'#ff8a3a',e:'#ffd38a'},
 blurb:'Its curling horns grew into iron-dark braziers, and it keeps a coal burning in each one. It headbutts to settle every argument.',
 found:'Fire zones and warm hills',role:'Bruiser: a horn ram that sets the target alight',evo:'Evolves after 25 victories',
 parts:[b(0,.75,0,.8,.6,1.05,'a'),b(0,1.08,.05,.7,.12,.9,'b'),b(0,.7,.5,.62,.5,.12,'b'),...m(.25,.27,.32,.16,.54,.16,'d'),...m(.25,.27,-.32,.16,.54,.16,'d'),
  b(0,1.05,.66,.38,.42,.38,'d'),b(0,.95,.9,.28,.24,.16,'d'),...eyes(.12,1.1,.855,.08,'g'),
  ...m(.24,1.3,.6,.14,.16,.18,'k'),...m(.36,1.28,.48,.14,.24,.14,'k',0,0,.4),...m(.42,1.08,.5,.14,.22,.14,'k',0,0,-.3),...m(.4,.95,.62,.18,.1,.18,'k'),...m(.4,1.01,.62,.13,.05,.13,'g'),b(0,.8,-.56,.18,.16,.12,'b')]},
{id:'pyrehorn',name:'Pyrehorn',el:'fire',line:'Brazier line',stage:3,
 pal:{a:'#8f8680',b:'#cfc6be',d:'#2c2523',k:'#4d3f35',m:'#b8502c',g:'#ff8a3a',G:'#ffd27a',e:'#ffd38a'},
 blurb:'Flames stand in the bowls of its great horns. Herds follow the oldest Pyrehorn through winter by the light it carries.',
 found:'High fire zones, rare',role:'Guardian: a burning aura that scorches every foe that comes close',evo:'Final stage',
 parts:[b(0,1.25,0,1.3,1,1.7,'a'),b(0,1.8,.05,1.15,.16,1.5,'b'),...m(.42,.45,.55,.26,.9,.26,'d'),...m(.42,.45,-.55,.26,.9,.26,'d'),...m(.42,.05,.58,.3,.1,.32,'d'),...m(.42,.05,-.52,.3,.1,.32,'d'),
  b(0,1.3,.86,.9,.7,.16,'m'),b(-.2,1.25,.95,.06,.5,.02,'g'),b(.16,1.3,.95,.06,.56,.02,'g'),b(0,1.75,1.05,.6,.66,.6,'d'),b(0,1.58,1.42,.44,.38,.24,'d'),...eyes(.2,1.82,1.355,.1,'g'),
  ...m(.36,2.12,.95,.22,.24,.28,'k'),...m(.58,2.18,.8,.22,.22,.3,'k',0,.3,.3),...m(.72,1.92,.74,.22,.36,.22,'k',0,0,-.2),...m(.66,1.66,.88,.24,.22,.26,'k',0,0,-.6),
  ...m(.62,1.5,1.06,.3,.14,.3,'k'),...m(.62,1.68,1.06,.2,.24,.2,'g'),...m(.62,1.86,1.06,.1,.14,.1,'G'),b(0,1.35,-.9,.26,.26,.18,'b')]},
// ---------- ICE: geode line (starter)
{id:'rimelet',name:'Rimelet',el:'ice',line:'Geode line',stage:1,starter:true,
 pal:{a:'#a9cdd4',b:'#e8f3f6',d:'#2b4a63',g:'#9fe6ff',e:'#1a2a3a'},
 blurb:'A tiny tortoise whose shell grows ice crystals the way trees grow buds. It hums when it is happy, and the crystals chime along.',
 found:'Ice zones and snowy shores',role:'Tank: a cold shell that chills every foe close by',evo:'Evolves after 10 victories',
 parts:[b(0,.24,-.02,.5,.14,.56,'d'),b(0,.36,-.02,.42,.12,.48,'b'),b(0,.52,0,.1,.22,.1,'g',0,.6,0),b(-.12,.48,-.12,.08,.14,.08,'g',.2,.5,.3),b(.13,.47,.08,.07,.12,.07,'g',-.2,.5,-.3),
  b(0,.22,.36,.22,.18,.2,'a'),...eyes(.065,.26,.465,.05),...m(.2,.08,.18,.12,.16,.12,'a'),...m(.2,.08,-.18,.12,.16,.12,'a'),b(0,.15,-.34,.08,.06,.1,'a')]},
{id:'shardshell',name:'Shardshell',el:'ice',line:'Geode line',stage:2,
 pal:{a:'#a9cdd4',b:'#e8f3f6',d:'#2b4a63',g:'#9fe6ff',e:'#1a2a3a'},
 blurb:'Every winter it adds a new spire. A Shardshell\'s age can be counted in crystals, like the rings of a tree.',
 found:'Ice zones',role:'Tank: a crystal guard that slows the foes around it',evo:'Evolves after 25 victories',
 parts:[b(0,.48,0,.9,.24,1,'d'),b(0,.66,0,.78,.16,.86,'b'),b(0,.92,0,.16,.38,.16,'g',0,.6,0),b(-.22,.86,-.2,.12,.28,.12,'g',.3,.4,.35),b(.24,.85,-.15,.12,.26,.12,'g',.2,.4,-.4),b(-.2,.84,.22,.1,.22,.1,'g',-.3,.4,.35),b(.18,.82,.25,.1,.2,.1,'g',-.3,.4,-.35),
  b(0,.5,.65,.34,.28,.32,'a'),b(0,.68,.66,.2,.06,.14,'g'),...eyes(.1,.55,.815,.07),...m(.38,.2,.34,.2,.32,.22,'a'),...m(.38,.2,-.34,.2,.32,.22,'a'),b(0,.34,-.58,.12,.1,.18,'a')]},
{id:'geodolith',name:'Geodolith',el:'ice',line:'Geode line',stage:3,
 pal:{a:'#a9cdd4',b:'#e8f3f6',d:'#2b4a63',j:'#86aeb7',g:'#9fe6ff',e:'#1a2a3a'},
 blurb:'An old Geodolith is half creature, half hill. Travellers have camped on one for a night without knowing.',
 found:'Deep in ice zones, rare',role:'Fortress: a crystal ward that holds back every foe near you',evo:'Final stage',
 parts:[b(0,.9,0,1.8,.5,2,'d'),b(0,1.22,0,1.6,.2,1.8,'b'),b(0,1.85,0,.34,1.1,.34,'g',0,.6,0),...spires(8,0,1.25,0,.58,.66,.45,.35,.22,.3),
  b(0,.95,1.15,.6,.48,.5,'a'),b(0,1.25,1.16,.5,.12,.3,'g'),b(0,.76,1.25,.5,.12,.4,'j'),...eyes(.17,1.02,1.405,.1),
  ...m(.7,.36,.62,.4,.72,.42,'a'),...m(.7,.36,-.62,.4,.72,.42,'a'),b(0,.66,-1.1,.2,.16,.3,'a')]},
// ---------- ICE: lynx line
{id:'frostkit',name:'Frostkit',el:'ice',line:'Lynx line',stage:1,
 pal:{a:'#e6eef4',b:'#b9cfe0',d:'#4f6d86',g:'#a6ecff',e:'#24506e'},
 blurb:'A fluffy kit with icicle tufts on its ears. It pounces on snowflakes and misses most of them.',
 found:'Pine forests near ice zones',role:'Skirmisher: fast pounces that slow the target',evo:'Evolves after 10 victories',
 parts:[b(0,.3,0,.3,.24,.5,'a'),...m(.1,.1,.16,.09,.2,.09,'a'),...m(.1,.1,-.16,.09,.2,.09,'a'),b(0,.48,.3,.3,.26,.26,'a'),b(0,.42,.44,.14,.1,.06,'b'),b(0,.45,.475,.05,.04,.02,'d'),
  ...m(.1,.66,.28,.08,.12,.06,'a'),...m(.11,.78,.28,.03,.14,.03,'g',0,0,-.15),...eyes(.08,.51,.435,.06),b(0,.38,-.3,.08,.08,.1,'b'),b(0,.43,-.05,.2,.02,.06,'b'),b(0,.43,-.16,.2,.02,.06,'b')]},
{id:'rimelynx',name:'Rimelynx',el:'ice',line:'Lynx line',stage:2,
 pal:{a:'#e6eef4',b:'#b9cfe0',c:'#f7fbfe',d:'#4f6d86',g:'#a6ecff',e:'#24506e'},
 blurb:'Silent on snow, it hunts by the sound of frost forming. The tufts on its ears pick up the faintest crackle.',
 found:'Ice zones at night',role:'Hunter: finds weakened foes and freezes them in place',evo:'Evolves after 25 victories',
 parts:[b(0,.62,0,.42,.36,.95,'a'),b(0,.46,0,.38,.06,.88,'c'),...m(.15,.25,.32,.12,.5,.12,'a'),...m(.15,.25,-.34,.12,.5,.12,'a'),...m(.15,.03,.35,.15,.06,.16,'b'),...m(.15,.03,-.32,.15,.06,.16,'b'),
  b(0,.82,.44,.5,.32,.2,'b'),b(0,.95,.56,.38,.32,.32,'a'),b(0,.87,.74,.18,.14,.08,'b'),b(0,.91,.785,.06,.04,.02,'d'),
  ...m(.13,1.18,.52,.09,.16,.07,'a',0,0,-.1),...m(.15,1.34,.52,.035,.2,.035,'g',0,0,-.2),...eyes(.1,.99,.725,.07),b(0,.75,-.52,.1,.1,.18,'a',.5),b(0,.82,-.62,.08,.08,.06,'d'),
  b(0,.81,0,.3,.02,.06,'b'),b(0,.81,-.16,.3,.02,.06,'b'),b(0,.81,-.32,.3,.02,.06,'b')]},
{id:'glacimane',name:'Glacimane',el:'ice',line:'Lynx line',stage:3,
 pal:{a:'#e6eef4',b:'#b9cfe0',c:'#f7fbfe',d:'#4f6d86',g:'#a6ecff',e:'#24506e'},
 blurb:'A mane of ice shards rings its neck and rattles when it growls. Mountain villages carve its face above their doors.',
 found:'High ice zones, rare',role:'Hunter: a roar that freezes everything close by',evo:'Final stage',
 parts:[b(0,1.05,0,.8,.65,1.65,'a'),b(0,.76,0,.74,.08,1.55,'c'),...m(.28,.42,.55,.22,.84,.22,'a'),...m(.28,.42,-.55,.22,.84,.22,'a'),...m(.28,.04,.58,.26,.08,.28,'b'),...m(.28,.04,-.52,.26,.08,.28,'b'),
  ...Array.from({length:11},(_,i)=>{const a=i/11*Math.PI*2;return b(Math.cos(a)*.44,1.42+Math.sin(a)*.44,.8,.12,.4,.12,'g',0,0,a-Math.PI/2)}),
  b(0,1.42,.78,.7,.7,.2,'b'),b(0,1.55,.98,.6,.5,.5,'a'),b(0,1.42,1.26,.28,.2,.12,'b'),b(0,1.48,1.325,.08,.06,.02,'d'),...eyes(.16,1.6,1.235,.1),
  ...m(.2,1.86,.92,.12,.2,.1,'a',0,0,-.1),...m(.23,2.08,.92,.05,.3,.05,'g',0,0,-.2),b(0,1.2,-.9,.16,.16,.3,'a',.4),b(0,1.3,-1.04,.13,.13,.1,'d'),
  b(0,1.42,.2,.08,.16,.08,'g',0,.6),b(0,1.42,-.2,.08,.16,.08,'g',0,.6),b(0,1.42,-.6,.08,.16,.08,'g',0,.6)]},
// ---------- LIGHTNING: coil line (starter)
{id:'coilet',name:'Coilet',el:'lightning',line:'Coil line',stage:1,starter:true,
 pal:{a:'#55658a',b:'#8394b8',c:'#b8703c',d:'#7a4424',g:'#8ff6ff',e:'#1c2238'},
 blurb:'A snail that wound its shell from copper. It sips static from the air before storms, and its feelers spark when you pet it.',
 found:'Lightning zones, on rocks after rain',role:'Caster: a short arc that jumps between two foes',evo:'Evolves after 10 victories',
 parts:[b(0,.06,.08,.24,.1,.56,'a'),b(0,.18,.32,.2,.18,.16,'b'),...eyes(.05,.21,.405,.045),...m(.06,.34,.34,.035,.16,.035,'b',0,0,-.15),...m(.075,.43,.34,.06,.06,.06,'g'),
  b(0,.2,-.06,.34,.08,.34,'c',0,.785),b(0,.265,-.06,.3,.05,.3,'g',0,.785),b(0,.33,-.06,.3,.08,.3,'c',0,.785),b(0,.395,-.06,.24,.05,.24,'g',0,.785),b(0,.455,-.06,.24,.08,.24,'c',0,.785),b(0,.52,-.06,.1,.06,.1,'d',0,.785)]},
{id:'spindyn',name:'Spindyn',el:'lightning',line:'Coil line',stage:2,
 pal:{a:'#55658a',b:'#8394b8',c:'#b8703c',d:'#7a4424',g:'#8ff6ff',e:'#1c2238'},
 blurb:'Its coil spins as it slides, building charge. Leave one alone overnight and it will light a lantern by morning.',
 found:'Lightning zones',role:'Caster: chains lightning through a small crowd',evo:'Evolves after 25 victories',
 parts:[b(0,.1,.15,.4,.16,.95,'a'),b(0,.32,.58,.32,.3,.24,'b'),...eyes(.08,.36,.705,.07),...m(.1,.58,.6,.05,.26,.05,'b',0,0,-.2),...m(.125,.73,.6,.09,.09,.09,'g'),
  ...([[.62,.36,'c'],[.56,.43,'g'],[.56,.5,'c'],[.48,.57,'g'],[.48,.64,'c'],[.4,.71,'g'],[.4,.78,'c'],[.3,.85,'g'],[.3,.92,'c']] satisfies [number,number,PaletteKey][]).map(([s,y,c],i)=>b(0,y,-.12-i*.012,s,c==='g'?.05:.09,s,c,0,.785)),
  b(0,1.02,-.23,.1,.16,.1,'d',0,.785),b(.32,.8,-.1,.16,.03,.03,'g',0,0,.6),b(-.3,.62,-.22,.14,.03,.03,'g',0,0,-.5)]},
{id:'dynamollusk',name:'Dynamollusk',el:'lightning',line:'Coil line',stage:3,
 pal:{a:'#55658a',b:'#8394b8',c:'#b8703c',d:'#7a4424',g:'#8ff6ff',e:'#1c2238'},
 blurb:'A slow, patient giant with a tower of coils on its back. When it is full, lightning arcs from the tip to the nearest enemy.',
 found:'Deep in lightning zones, rare',role:'Artillery: calls bolts down on distant foes',evo:'Final stage',
 parts:[b(0,.05,.25,.78,.08,1.78,'b'),b(0,.18,.25,.7,.24,1.7,'a'),b(0,.56,1.02,.52,.5,.4,'b'),...eyes(.13,.62,1.225,.1),...m(.16,1,1.02,.07,.44,.07,'b',0,0,-.2),...m(.2,1.25,1.02,.13,.13,.13,'g'),
  ...Array.from({length:14},(_,i)=>{const g=i%2===1,s=.95-i*.04;return b(0,.42+i*.135,-.1,s,g?.06:.11,s,g?'g':'c',0,.785)}),
  b(0,2.36,-.1,.24,.14,.24,'d',0,.785),b(0,2.56,-.1,.36,.36,.36,'g',.6,.6),b(.45,2.4,-.1,.55,.04,.04,'g',0,0,-.4),b(-.4,2.25,0,.45,.04,.04,'g',0,.5,.5),b(0,2.3,.32,.04,.04,.45,'g',.4)]},
// ---------- LIGHTNING: bell line
{id:'nimbell',name:'Nimbell',el:'lightning',line:'Bell line',stage:1,float:true,
 pal:{a:'#d9dde8',b:'#b7a9cf',d:'#6f6290',g:'#ffe066',e:'#2b2340'},
 blurb:'A little cloud with a bell-shaped body underneath. It drifts after travellers and rings when weather is coming.',
 found:'Over lightning zones on cloudy days',role:'Support: a ringing chime that stuns foes nearby for a moment',evo:'Evolves after 10 victories',
 parts:[b(0,.78,0,.42,.18,.36,'a'),b(-.16,.74,.04,.2,.14,.24,'a'),b(.17,.75,-.03,.22,.15,.24,'a'),b(0,.88,0,.22,.1,.2,'a'),b(0,.6,0,.32,.2,.3,'b'),b(0,.5,0,.38,.04,.36,'d'),...eyes(.07,.62,.155,.05),
  b(-.1,.36,0,.04,.24,.04,'d'),b(-.1,.22,0,.06,.05,.06,'g'),b(.1,.38,.02,.04,.2,.04,'d'),b(.1,.26,.02,.06,.05,.06,'g'),b(0,.33,-.08,.04,.28,.04,'d'),b(0,.17,-.08,.06,.05,.06,'g')]},
{id:'stormbell',name:'Stormbell',el:'lightning',line:'Bell line',stage:2,float:true,
 pal:{a:'#9aa1b5',b:'#a596c4',d:'#5f5380',g:'#ffe066',e:'#2b2340'},
 blurb:'Its cloud darkens as it charges. The tips of its tendrils sting with a jolt that numbs for a moment.',
 found:'Lightning zones in storms',role:'Controller: stings that stun a foe briefly',evo:'Evolves after 25 victories',
 parts:[b(0,1.42,0,.75,.3,.62,'a'),b(-.32,1.36,.06,.36,.24,.42,'a'),b(.33,1.37,-.05,.38,.26,.42,'a'),b(0,1.6,0,.42,.18,.38,'a'),b(.1,1.24,.25,.3,.16,.16,'a'),
  b(0,1.1,0,.56,.34,.52,'b'),b(0,.92,0,.64,.06,.6,'d'),b(0,1,0,.3,.08,.3,'g'),...eyes(.12,1.14,.265,.08),
  ...[[-.22,.12],[.2,.15],[0,-.2],[-.12,-.14],[.16,-.12]].map(([x,z],i)=>[b(x,.66-i*.02,z,.05,.48,.05,'d',0,0,(i%2?.1:-.1)),b(x+(i%2?-.02:.02),.4-i*.02,z,.08,.07,.08,'g')]).flat()]},
{id:'tempestine',name:'Tempestine',el:'lightning',line:'Bell line',stage:3,float:true,
 pal:{a:'#5d6478',b:'#8b7bb0',d:'#4a4068',g:'#ffe066',G:'#fff7cf',e:'#1d1830'},
 blurb:'A walking thunderhead. Its tendrils drag lightning along the ground, and the air smells of rain wherever it goes.',
 found:'Lightning zones in the worst storms, rare',role:'Artillery: a storm that strikes the area around it',evo:'Final stage',
 parts:[b(0,2.3,0,1.3,.5,1.1,'a'),b(-.6,2.2,.1,.6,.4,.7,'a'),b(.62,2.22,-.08,.66,.42,.7,'a'),b(0,2.6,-.05,.8,.3,.7,'a'),b(.2,2.05,.45,.5,.26,.3,'a'),b(-.3,2.65,.2,.4,.22,.35,'a'),
  b(0,1.82,0,.9,.5,.82,'b'),b(0,1.55,0,1,.08,.94,'d'),b(0,1.68,0,.5,.12,.5,'g'),...eyes(.18,1.86,.415,.12),
  ...[[-.36,.2],[.34,.24],[0,-.36],[-.24,-.26],[.28,-.22],[.02,.36],[-.42,-.04]].map(([x,z])=>[b(x,1.22,z,.07,.6,.07,'d',0,0,.12),b(x-.06,.72,z,.07,.5,.07,'d',0,0,-.18),b(x,.42,z,.11,.11,.11,'g')]).flat(),
  b(.75,1.9,.2,.04,.5,.04,'G',0,0,.5),b(-.7,1.95,-.1,.04,.45,.04,'G',0,0,-.45)]},
// ---------- ARCANE: rune hare line (starter)
{id:'runekit',name:'Runekit',el:'arcane',line:'Rune line',stage:1,starter:true,
 pal:{a:'#a99bc4',b:'#e3dcef',d:'#5b4b7a',g:'#c58bff',e:'#2a1e3a'},
 blurb:'Two crystal buds poke through its fur, and they glow when it dreams. It can hop a short way without touching the ground.',
 found:'Arcane zones and old ruins',role:'Skirmisher: blinks behind a foe to strike',evo:'Evolves after 10 victories',
 parts:[b(0,.24,0,.3,.26,.36,'a'),b(0,.2,.12,.22,.18,.14,'b'),...m(.14,.16,-.08,.1,.18,.22,'a'),...m(.13,.03,.02,.08,.05,.2,'b'),...m(.08,.06,.16,.06,.12,.06,'a'),
  b(0,.46,.14,.26,.22,.24,'a'),b(0,.44,.265,.05,.04,.02,'d'),...eyes(.08,.49,.265,.05),...m(.06,.72,.1,.07,.3,.05,'a',-.1,0,-.08),...m(.06,.72,.13,.04,.24,.01,'b',-.1,0,-.08),
  ...m(.1,.62,.2,.05,.08,.05,'g',0,.6,-.3),b(0,.28,-.2,.1,.1,.08,'b')]},
{id:'jackalumen',name:'Jackalumen',el:'arcane',line:'Rune line',stage:2,
 pal:{a:'#a99bc4',b:'#e3dcef',d:'#5b4b7a',g:'#c58bff',e:'#2a1e3a'},
 blurb:'Its crystal antlers hold old spells like a jar holds light. A rune flickers on its flank just before it blinks away.',
 found:'Arcane zones',role:'Skirmisher: blinks between foes, striking each',evo:'Evolves after 25 victories',
 parts:[b(0,.55,0,.42,.44,.62,'a'),b(0,.5,.22,.32,.34,.22,'b'),...m(.2,.32,-.14,.14,.34,.4,'a'),...m(.19,.04,.02,.12,.07,.38,'b'),...m(.12,.16,.28,.08,.3,.08,'a'),
  b(0,.92,.32,.36,.3,.34,'a'),b(0,.86,.5,.16,.12,.06,'b'),b(0,.9,.535,.06,.04,.02,'d'),...eyes(.12,.96,.495,.07),
  ...m(.1,1.32,.18,.09,.5,.06,'a',-.25,0,-.08),...m(.1,1.32,.215,.05,.4,.01,'b',-.25,0,-.08),
  ...m(.14,1.17,.36,.05,.28,.05,'g',0,0,-.3),...m(.24,1.3,.36,.04,.18,.04,'g',0,0,-.9),...m(.15,1.35,.42,.04,.16,.04,'g',.5,0,-.2),...m(.212,.55,0,.02,.14,.14,'g',0,0,0),b(0,.6,-.33,.12,.12,.08,'b')]},
{id:'astralope',name:'Astralope',el:'arcane',line:'Rune line',stage:3,
 pal:{a:'#9a8bb8',b:'#e3dcef',d:'#5b4b7a',g:'#c58bff',G:'#f0dcff',e:'#2a1e3a'},
 blurb:'Runes orbit its great crystal antlers. Scholars follow Astralope herds to read the spells left in their trails.',
 found:'Deep in arcane zones, rare',role:'Caster: rains rune bolts on everything in sight',evo:'Final stage',
 parts:[b(0,1.25,0,.7,.6,1.4,'a'),b(0,.98,0,.6,.08,1.3,'b'),...m(.24,.5,.5,.14,1,.14,'a'),...m(.24,.5,-.5,.16,1,.16,'a'),...m(.24,.04,.52,.16,.08,.2,'d'),...m(.24,.04,-.5,.18,.08,.2,'d'),
  b(0,1.6,.75,.3,.6,.3,'a',.5),b(0,2,1,.4,.34,.44,'a'),b(0,1.92,1.25,.22,.18,.14,'b'),...eyes(.14,2.04,1.225,.08),
  ...m(.16,2.24,.78,.1,.46,.06,'a',-1.1,0,-.2),
  ...m(.18,2.38,.95,.07,.5,.07,'g',0,0,-.35),...m(.38,2.66,.92,.06,.4,.06,'g',0,0,-.9),...m(.28,2.8,1.02,.06,.36,.06,'g',.4,0,-.15),...m(.55,2.86,.9,.05,.3,.05,'g',0,0,-.5),
  ...[[.75,2.7,1],[-.7,2.95,.9],[.3,3.15,.95],[-.35,2.55,1.15],[0,3.2,1]].map(([x,y,z],i)=>b(x,y,z,.1,.1,.1,i%2?'G':'g',.6,.6)),
  ...[[.355,1.4,.3],[.355,1.2,-.2],[.355,1.35,-.45],[-.355,1.3,.1],[-.355,1.15,-.35]].map(([x,y,z])=>b(x,y,z,.02,.08,.08,'G')),b(0,1.4,-.75,.16,.16,.1,'b')]},
// ---------- ARCANE: vault line
{id:'coffret',name:'Coffret',el:'arcane',line:'Vault line',stage:1,
 pal:{a:'#7b4a2b',b:'#a8693e',c:'#cfa54a',d:'#2a1810',g:'#c58bff',t:'#d46a8a',e:'#fff2c8'},
 blurb:'A small chest that sat in a ruin long enough to wake up. It peeks out from under its lid and hoards shiny things.',
 found:'Ruins and dungeons, among real chests',role:'Collector: fetches dropped loot to you',evo:'Evolves after 10 victories',
 parts:[b(0,.2,0,.44,.26,.34,'a'),...m(.15,.2,0,.05,.27,.35,'c'),b(0,.335,0,.4,.02,.3,'d'),b(0,.35,0,.3,.02,.2,'g'),b(0,.44,-.12,.46,.12,.36,'b',-.6),...m(.15,.44,-.12,.05,.13,.37,'c',-.6),
  ...m(.08,.385,.06,.06,.05,.04,'e'),b(0,.35,.19,.12,.02,.14,'t',.2),b(0,.27,.175,.08,.08,.02,'c'),...m(.14,.04,.1,.07,.08,.07,'a'),...m(.14,.04,-.1,.07,.08,.07,'a')]},
{id:'lockjaw',name:'Lockjaw',el:'arcane',line:'Vault line',stage:2,
 pal:{a:'#6e4026',b:'#9a5e37',c:'#cfa54a',d:'#2a1810',g:'#c58bff',t:'#d46a8a',w2:'#f3ead8',e:'#fff2c8'},
 blurb:'It sits very still among real chests and waits. If you open it, it opens you back.',
 found:'Dungeons, rare among chests',role:'Ambusher: a heavy bite that roots the target',evo:'Evolves after 25 victories',
 parts:[b(0,.45,0,.8,.42,.6,'a'),...m(.28,.45,0,.07,.43,.61,'c'),b(0,.66,0,.72,.02,.52,'d'),b(0,.67,0,.5,.02,.34,'g'),b(0,.86,-.2,.82,.2,.62,'b',-.85),...m(.28,.86,-.2,.07,.21,.63,'c',-.85),
  ...Array.from({length:6},(_,i)=>b(-.3+i*.12,.7,.27,.07,.08,.05,'w2')),...Array.from({length:6},(_,i)=>b(-.3+i*.12,.92,.08,.07,.07,.05,'w2',-.85)),
  ...m(.15,.74,.1,.1,.08,.05,'e'),b(0,.7,.38,.2,.03,.3,'t',.3),...m(.32,.12,.22,.08,.24,.08,'a',0,0,.4),...m(.32,.12,-.22,.08,.24,.08,'a',0,0,.4)]},
{id:'vaultmaw',name:'Vaultmaw',el:'arcane',line:'Vault line',stage:3,
 pal:{a:'#3c4048',b:'#555a64',c:'#cfa54a',d:'#120d10',g:'#c58bff',G:'#f0dcff',t:'#c45a7c',w2:'#f3ead8',e:'#f0dcff'},
 blurb:'An iron vault that grew legs and an appetite. Beat one and, the story goes, it spills a hoard of loot.',
 found:'The deepest dungeons, rare',role:'Bruiser: a crushing gulp that holds a foe fast',evo:'Final stage',
 parts:[b(0,1.15,0,1.4,.8,1.1,'a'),...m(.5,1.15,0,.1,.81,1.11,'c'),b(0,1.56,0,1.3,.03,1,'d'),b(0,1.58,0,.9,.03,.6,'g'),b(0,1.92,-.42,1.42,.3,1.12,'b',-.95),...m(.5,1.92,-.42,.1,.31,1.13,'c',-.95),
  ...Array.from({length:9},(_,i)=>b(-.56+i*.14,1.62,.5,.09,.12,.06,'w2')),...Array.from({length:9},(_,i)=>b(-.56+i*.14,1.98,.12,.09,.11,.06,'w2',-.95)),
  ...m(.25,1.66,.2,.16,.1,.06,'e'),b(0,1.6,.75,.3,.04,.5,'t',.35),b(0,1.15,.56,.22,.22,.03,'G'),...[-.4,0,.4].flatMap(z=>[...m(.75,.75,z,.12,.5,.12,'b',0,0,.7),...m(1,.32,z,.1,.6,.1,'a',0,0,-.25)])]},
// ---------- LEGENDARIES
{id:'ashwhale',name:'Ashwhale',title:'the Smoulder Leviathan',el:'fire',line:'Legendary',stage:0,legend:true,float:true,
 pal:{a:'#2f2729',b:'#5b4a48',d:'#151012',s:'#8a8185',g:'#ff7a30',G:'#ffd27a',e:'#ffcf4a'},
 blurb:'A whale of ash and ember that swims through the sky over the fire lands. Sightings come with a rain of warm cinders.',
 found:'Over fire zones on a blood-moon night, one per world',role:'Legendary companion: cinder rain over the battlefield',evo:'Does not evolve',
 parts:(()=>{seed=11;const o=[b(0,1.6,0,1.3,1.1,3.4,'a'),b(0,1.08,.2,1.1,.12,2.8,'b'),b(0,1.7,1.9,1.2,.95,.6,'a'),b(0,1.42,2.21,1.1,.05,.02,'d'),...m(.61,1.78,1.75,.03,.14,.2,'g'),
  ...m(.95,1.2,.8,.8,.08,.5,'a',0,.3,-.35),b(0,2.25,-.3,.12,.3,.6,'a',-.3),b(0,1.6,-2,.8,.6,.8,'a'),b(0,1.62,-2.6,.4,.36,.6,'a'),...m(.55,1.66,-3,.9,.08,.5,'a',0,.4,0),
  b(0,2.2,1,.2,.1,.2,'d'),b(0,2.5,1,.3,.3,.3,'s'),b(.1,2.9,.9,.4,.36,.4,'s'),b(-.05,3.35,.8,.5,.4,.5,'s'),b(.05,2.95,.95,.08,.08,.08,'G')];
  for(let i=0;i<14;i++)o.push(b(-.5+rnd(),2.16,-1.5+rnd()*3,.1+rnd()*.08,.03,.1+rnd()*.08,i%4?'g':'G'));
  for(let i=0;i<8;i++){const x=i%2?.655:-.655;o.push(b(x,1.35+rnd()*.5,-1.4+rnd()*2.6,.02,.1,.12,'g'))}return o})()},
{id:'aurorel',name:'Aurorel',title:'the Boreal Elk',el:'ice',line:'Legendary',stage:0,legend:true,
 pal:{a:'#d7e2ea',b:'#8ea5b8',d:'#2f4252',g:'#8ef0ff',h:'#7cf2c4',v:'#b893ff',e:'#1b2a36'},
 blurb:'Its antlers catch the aurora and hold it. Where it walks, frost blooms into crystal flowers.',
 found:'Deep ice zones under the northern lights, one per world',role:'Legendary companion: a frost field that slows foes and heals you and the squad',evo:'Does not evolve',
 parts:[b(0,1.9,0,1.1,1,2.2,'a'),b(0,2.32,-.1,1,.3,1.6,'b'),...m(.36,.75,.78,.2,1.5,.22,'a'),...m(.36,.75,-.8,.2,1.5,.22,'a'),...m(.36,.04,.8,.24,.08,.28,'d'),...m(.36,.04,-.78,.24,.08,.28,'d'),
  b(0,2.3,1.2,.7,1,.6,'a',.5),b(0,2.85,1.55,.5,.5,.7,'a'),b(0,2.72,1.95,.38,.34,.3,'b'),...eyes(.2,2.92,1.905,.08),
  b(0,2.45,1.7,.05,.3,.05,'g'),b(-.09,2.48,1.68,.04,.22,.04,'g'),b(.09,2.48,1.68,.04,.22,.04,'g'),...m(.28,3.06,1.4,.16,.12,.08,'a',0,0,-.4),
  ...m(.45,3.35,1.4,.1,.8,.1,'g',0,0,-.6),...m(.85,3.75,1.3,.1,.6,.1,'h',0,0,-.2),...m(.6,3.75,1.55,.08,.4,.08,'v',.3,0,-.1),...m(1.05,4.1,1.2,.08,.45,.08,'g',0,0,-.4),...m(.95,3.6,1.25,.45,.08,.3,'h',0,0,-.5),...m(.75,4.1,1.4,.07,.36,.07,'v',.2,0,.15),
  b(0,2.2,-1.15,.2,.25,.1,'b'),...[[.4,.02,1.3],[-.6,.02,.4],[.7,.02,-1.2]].map(([x,y,z])=>b(x,y+.08,z,.1,.16,.1,'g',0,.6))]},
{id:'thunderstilt',name:'Thunderstilt',title:'the Storm Heron',el:'lightning',line:'Legendary',stage:0,legend:true,
 pal:{a:'#8a93a6',b:'#c9cfdb',c:'#b8703c',d:'#2d3242',g:'#ffe066',G:'#fff7cf',e:'#ffe066'},
 blurb:'It wades through storm clouds on copper legs and spears lightning with its beak.',
 found:'Lightning zones in a thunderstorm, one per world',role:'Legendary companion: a lightning spear that pierces a line of foes',evo:'Does not evolve',
 parts:[...m(.18,1,0,.08,2,.08,'c'),...m(.18,1.05,0,.12,.1,.12,'d'),...m(.18,.03,.15,.1,.04,.4,'c'),b(0,2.25,0,.6,.55,1.1,'a',-.15),b(0,2.05,.1,.5,.2,.9,'b',-.15),...m(.33,2.3,-.15,.1,.5,1.1,'d',-.15),
  b(0,2.2,-.75,.35,.08,.5,'d',-.3),b(0,2.12,-.95,.25,.06,.4,'d',-.45),b(0,2.75,.5,.18,.6,.18,'b',.3),b(0,3.25,.62,.16,.5,.16,'b',-.25),b(0,3.55,.72,.24,.22,.34,'a'),b(0,3.52,1.1,.08,.08,.5,'c'),
  ...m(.125,3.6,.8,.02,.06,.06,'e'),b(0,3.72,.55,.3,.16,.3,'b'),b(0,3.82,.4,.22,.12,.3,'b',-.3),b(.12,3.86,.3,.18,.1,.24,'b',-.5),
  b(0,3.52,1.4,.03,.03,.2,'G'),...m(.39,2.4,-.2,.02,.03,.7,'g',-.15,0,0),b(.12,3.2,1.25,.04,.36,.04,'G',0,0,.5),b(-.1,3,1.2,.04,.3,.04,'g',0,0,-.6)]},
{id:'orrery',name:'Orrery',title:'the Star Loom',el:'arcane',line:'Legendary',stage:0,legend:true,float:true,
 pal:{a:'#2b2440',b:'#d9c98a',d:'#151020',g:'#c58bff',G:'#fff2c8',v:'#8fd0ff',e:'#c58bff'},
 blurb:'A living clockwork of rings and stars. It turns slowly, and some say it is still building the night sky.',
 found:'Deep arcane zones at midnight, one per world',role:'Legendary companion: slows time around foes',evo:'Does not evolve',
 parts:[b(0,2.4,0,.9,.9,.9,'a'),...m(.46,2.4,0,.02,.6,.6,'d'),b(0,2.4,.46,.44,.26,.02,'G'),b(0,2.4,.475,.14,.22,.02,'d'),b(0,2.88,0,.5,.06,.5,'b'),b(0,1.92,0,.5,.06,.5,'b'),
  {p:[0,2.4,0],r:[0,0,0],spin:.5,kids:[...ring(1.15,.07,'b'),b(1.15,0,0,.24,.24,.24,'G'),b(-1.15,0,0,.16,.16,.16,'g'),b(0,0,1.15,.12,.12,.12,'v')]},
  {p:[0,2.4,0],r:[1.1,0,.4],spin:-.7,kids:[...ring(1.5,.06,'b'),b(0,0,1.5,.22,.22,.22,'v'),b(1.5,0,0,.14,.14,.14,'G')]},
  {p:[0,2.4,0],r:[.3,0,-1.2],spin:.35,kids:[...ring(.78,.05,'b'),b(.78,0,0,.13,.13,.13,'G')]},
  b(0,1.2,0,.28,.28,.28,'a',.6,.6),b(0,.75,0,.16,.16,.16,'g',.6,.6),b(0,.45,0,.08,.08,.08,'G',.6,.6)]},
];
