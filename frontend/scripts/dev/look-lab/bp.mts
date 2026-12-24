import { seedClimate, surfaceBlockAt } from '/tmp/hand10/frontend/src/world/climate.ts';
import { visitAt, layWay, poseAt, newPose } from '/tmp/hand10/frontend/src/world/isleback.ts';
seedClimate(12345 + 0x100000000); const v = visitAt(+(process.argv[2] ?? 360))!, w = layWay(v, (x, z) => surfaceBlockAt(x, z).groundY), p = newPose();
for (const c of [-60,-40,-25,-10,0,15,30,45,60].map((k) => v.at + k)) { poseAt(c, w, p); console.log(c, p.at.toArray().map((n) => n | 0).join(' '), 'heads', p.heads.toArray().map((n) => n.toFixed(2)).join(' '), 'bank', p.bank.toFixed(2), 'hour', ((6 + (c % 1200) / 1200 * 24)).toFixed(1)); }
