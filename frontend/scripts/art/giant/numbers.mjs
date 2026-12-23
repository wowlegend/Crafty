// The plan's numbers as JSON, for the Python that sculpts over them: node numbers.mjs > plan.json (Node 24 reads the .ts).
import * as P from '../../../src/missions/giant/plan.ts';
const { PROFILE, BELLY, WIDE, LONG, VINES, BARNACLES, CRYSTALS, HEART, LEGS, ARMS, EYES } = P;
console.log(JSON.stringify({ PROFILE, BELLY, WIDE, LONG, VINES, BARNACLES, CRYSTALS, HEART, LEGS, ARMS, EYES }));
