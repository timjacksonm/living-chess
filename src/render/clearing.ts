import type { Vector3 } from "three/webgpu";

export const CLEARING = 35;
const FLOOR = -14;
const NARROWS = { from: 1, by: 1.8 };
const HALVINGS = 14;

export const isClear = ({ x, y, z }: Vector3) =>
  y >= FLOOR && Math.hypot(x, z) <= CLEARING - Math.max(0, NARROWS.from - y) * NARROWS.by;

export function keepClear(eye: Vector3, target: Vector3): boolean {
  if (isClear(eye)) return false;
  const outside = eye.clone();
  let [inside, beyond] = [0, 1];
  for (let i = 0; i < HALVINGS; i++) {
    const half = (inside + beyond) / 2;
    if (isClear(eye.lerpVectors(target, outside, half))) inside = half;
    else beyond = half;
  }
  eye.lerpVectors(target, outside, inside);
  return true;
}
