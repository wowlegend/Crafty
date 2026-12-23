import { useContext } from 'react';
import { useFrame } from '@react-three/fiber';
import { EffectComposerContext } from '@react-three/postprocessing';
import { HueSaturationEffect, BrightnessContrastEffect, type Effect } from 'postprocessing';
import { skyFrameRef } from './mood.ts';
import { liveEffect } from './liveEffect.js';

// MoodGradeDriver -- writes the colour grade (saturation/brightness/contrast) onto the LIVE HueSaturation +
// BrightnessContrast post effects each frame (reached via the composer context).
//
// The grade is the published sky frame's (render/mood.js skyFrameRef: the colour script's per-key grade under the
// danger overlays). A re-sample of the mood with no cycle would hold the grade at noon's whatever the hour.

// A strong saturation or a dark grade takes a channel under 0, where the sRGB curves round BrightnessContrast are not a
// number and the bloom added after them is lost: a black hole in the glow round every fire of the dragon's arena. So
// neither effect hands one on; render/nodePostFx.jsx brightnessContrastNode is the same for WebGPU.
const FLOOR = 'outputColor.rgb=max(outputColor.rgb,0.0);}';
function floorAtBlack(effect: Effect) {
  const own = effect as unknown as { getFragmentShader(): string; setFragmentShader(shader: string): void }; // kept for its subclasses
  const shader = own.getFragmentShader();
  if (!shader.endsWith(FLOOR)) own.setFragmentShader(shader.replace(/\}\s*$/, FLOOR));
}

export const MoodGradeDriver = () => {
  const ctx = useContext(EffectComposerContext);
  useFrame(() => {
    const hue = liveEffect(ctx?.composer, HueSaturationEffect), bc = liveEffect(ctx?.composer, BrightnessContrastEffect);
    if (!hue && !bc) return;
    const g = skyFrameRef.current.grade;
    if (hue) { floorAtBlack(hue); hue.saturation = g.saturation; }
    if (bc) { floorAtBlack(bc); bc.brightness = g.brightness; bc.contrast = g.contrast; }
  });
  return null;
};
