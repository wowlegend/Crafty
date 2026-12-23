// Where the WebGPU renderer hangs the parts of the sky only it can draw (render/SkyLife.jsx: the marched clouds and all
// that falls and flies): render/webgpuRenderer.js fills it before the scene mounts, so three's node build stays out of
// the boot chunk. Empty under WebGL, which keeps its painted dome and a plain fall of rain or snow.
let SkyLife = null;
let makeSun = null;
export function setSkyLife(component, sunMaterial) { SkyLife = component; makeSun = sunMaterial; }
export const skyLife = () => SkyLife;
/** The material of the sun the light shafts are cast from, or null: the plain bright ball. */
export const sunMaterialFactory = () => makeSun;
