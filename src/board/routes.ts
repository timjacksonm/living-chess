import type { Spot } from "./paths.ts";
import { SQUARE_SIZE, squareCenter } from "./squares.ts";

const HALF = SQUARE_SIZE / 2;

export function routeOf(from: number, to: number): Spot[] {
  const start = squareCenter(from);
  const end = squareCenter(to);
  const across = (end.x - start.x) / SQUARE_SIZE;
  const down = (end.z - start.z) / SQUARE_SIZE;
  if (Math.abs(across) + Math.abs(down) !== 3 || across === 0 || down === 0) return [end];
  const [right, back] = [Math.sign(across), Math.sign(down)];
  const first = { x: start.x + right * HALF, z: start.z + back * HALF };
  const second = { x: end.x - right * HALF, z: end.z - back * HALF };
  return [first, second, end];
}

export function castlingRoute(from: number, to: number): Spot[] {
  const start = squareCenter(from);
  const end = squareCenter(to);
  const right = Math.sign(end.x - start.x);
  const front = start.z - Math.sign(start.z) * HALF;
  return [{ x: start.x + right * HALF, z: front }, { x: end.x - right * HALF, z: front }, end];
}

export const lengthOf = (from: Spot, route: readonly Spot[]): number => {
  let total = 0;
  let last = from;
  for (const spot of route) {
    total += Math.hypot(spot.x - last.x, spot.z - last.z);
    last = spot;
  }
  return total;
};
