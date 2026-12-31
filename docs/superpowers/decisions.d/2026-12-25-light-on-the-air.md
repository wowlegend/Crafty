# Light on the air

The inside of a wood was green on green: the sun came down in spots on the ground and nothing showed the way it had come. The air
itself is lit now (`render/airLight.ts`): a small picture whose points walk from the eye to what they see and ask the sun's own shadow maps twelve times
on the way whether light is there. So the beams are true ones, of leaves, roofs, rocks and the moon, whichever way the eye looks. The older shafts (`nodePostFx.tsx`
buildSunShafts) stay for the sun's own face among clouds, which no shadow map knows.

It is worked out at 0.6 of the soft light's own width and height (a beam is soft, and a third of the points hold it), by day and night, only where it shows: under trees, and in the open while the light is low. Elsewhere
the pass does not run. `window.__craftyPasses` has it as `air`.

**Lit air covers, it does not add** (2026-12-31). The first one added its light to what lay behind, and a walk through the running game showed what that
does: from under a tree or a floating rock the sunny land beyond burned out to white (the jungle's falls, a lake at dusk). Now it lays the light's colour over at
most half of what is behind, and past its reach it thins, since far land has haze of its own.

**Golden shafts through a wood's roof** (2026-12-31). No shadow map is fine enough for the holes between leaves, so a jungle had mist and not one beam. The holes are
made up: one at most in each square of 2.6 m of a flat plane 13 m over the ground the eye stands on, each a hash of its square. All light is parallel, so seen along it a
shaft is one round hole and a look is a straight line past round holes: how long the look is in each is known exactly, with no steps and so no noise. A shaft shows only
where the shadow maps say that it is shade (it never crosses a clearing), only under trees, and fades where the picture as a whole is bright: among firs that stand
apart, on snow, it looked like streaks painted on the day. What it falls on is lit in the same pass. When the ground rises or falls by 7 m the plane is cut anew while the
shafts are faded out. By night they are the moon's.

**A phone has all of it** (2026-12-31). There the picture is worked out from the one shadow map a phone has, at a sixth of the points a phone shades, and laid over the
finished frame, since a pass of its own before the frame is rebuilt would cost more than the light itself. With no filter over time behind it, its steps begin at one of
four places, the same in every frame, and four reads take the four together: nothing swims. The mean of the picture, which a laptop reads from its last mip, is looked up
at two dozen places by the corners of the screen, for each mip is a pass and passes are what a phone's card pays for.
