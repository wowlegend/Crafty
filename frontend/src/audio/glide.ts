/**
 * Move an AudioParam from where it is now to `value` over `seconds`. A bare linearRampToValueAtTime draws its line from the
 * param's LAST event, not from now: ramp a gain set a minute ago and it is most of the way there at the first sample.
 */
export function glide(param: AudioParam, value: number, now: number, seconds: number) {
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + seconds);
}
