import { Easing, interpolate, random } from 'remotion';

export function easeOutCubic(t: number): number {
  return Easing.out(Easing.cubic)(Math.min(1, Math.max(0, t)));
}

export function easeInOutCubic(t: number): number {
  return Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, t)));
}

export function clamp01(val: number): number {
  return Math.min(1, Math.max(0, val));
}

export function progressBetween(
  frame: number,
  startFrame: number,
  endFrame: number
): number {
  if (endFrame <= startFrame) {
    return frame >= endFrame ? 1 : 0;
  }
  return interpolate(frame, [startFrame, endFrame], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}

export function seededRange(seed: string, min: number, max: number): number {
  return min + random(seed) * (max - min);
}
