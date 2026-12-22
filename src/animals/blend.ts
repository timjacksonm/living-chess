export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));

export const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};

export const between = (a: number, b: number, x: number) => ease((x - a) / (b - a));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const turnBetween = (from: number, to: number) =>
  Math.atan2(Math.sin(to - from), Math.cos(to - from));
