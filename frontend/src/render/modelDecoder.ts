// modelDecoder.ts — unpacks the models' meshes in a worker of its own. On the page a body with its far copy and its clips
// took up to a fifth of a second, in the middle of a frame, when its kind first came into view.
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

if (typeof Worker !== 'undefined') MeshoptDecoder.useWorkers(1);
export { MeshoptDecoder };
