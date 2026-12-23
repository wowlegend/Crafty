// fishPose.js: what fishing looks like now, plain numbers read by the frame loops: the rod, the line, the float, the fish.
// In the boot chunk, so the hands (render/playerRender.jsx) can put the wand away; the rest of fishing is its own chunk.
export const fishPose = {
  rod: 0,            // how far the rod is out, 0 to 1
  swing: 0,          // the cast's flick: back at -1, forward at 1
  bend: 0,           // the rod's bend toward the float, 0 to 1
  tip: { x: 0, y: 0, z: 0 }, // the rod's tip in the hands' own view space
  cast: null,        // line.js's cast while the line is out
  from: null,        // where it was made from and which way: { x, z, dx, dz }
  fx: 0, fy: 0, fz: 0, // the float in the world
  tension: 0, running: false,
};
