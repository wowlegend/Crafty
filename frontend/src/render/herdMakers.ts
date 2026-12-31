// herdMakers.ts: what herds.job.ts makes, by name; and the page, where there is no worker. The bodies of the beasts for whoever is near one, and for whoever stands beside it.
import type { Breed } from '../world/herds.ts';
import { herdPoints } from './herdShape.ts';

const both = (breed: Breed) => () => ({ near: herdPoints(breed, 'near'), close: herdPoints(breed, 'close') });
export const WORKS = { horse: both('horse'), lyrehorn: both('lyrehorn'), oryx: both('oryx'), caribou: both('caribou') };
