import type { Spot } from "../../board/paths.ts";
import { SPAN } from "./assets.ts";
import { SQUARE } from "./influence.ts";

const COURSE_SIZE = 256;
const MOUTH = { x: 8.75, z: 2, half: 0.4 };
const CELL = SPAN / COURSE_SIZE;
const REACH = 2;
const SPREAD = 4;
const DEEP = 0.11;
const NEIGHBOURS = [-1, 0, 1].flatMap((dx) =>
  [-1, 0, 1].filter((dz) => dx !== 0 || dz !== 0).map((dz) => ({ dx, dz })),
);

export interface Course {
  isWet: (x: number, z: number) => boolean;
  isMouth: (x: number, z: number) => boolean;
  leftAt: (x: number, z: number) => number;
  flowAt: (x: number, z: number) => readonly [number, number];
  onward: (x: number, z: number) => Spot;
  waterNear: (x: number, z: number) => Spot | null;
}

const middle = (index: number) => (index + 0.5) * CELL - SPAN / 2;
const cellOf = (x: number, z: number): number => {
  const at = (value: number) =>
    Math.min(COURSE_SIZE - 1, Math.max(0, Math.floor((value + SPAN / 2) / CELL)));
  return at(z) * COURSE_SIZE + at(x);
};

function nextTo(cell: number, dx: number, dz: number): number | null {
  const x = (cell % COURSE_SIZE) + dx;
  const z = Math.floor(cell / COURSE_SIZE) + dz;
  const inside = x >= 0 && z >= 0 && x < COURSE_SIZE && z < COURSE_SIZE;
  return inside ? z * COURSE_SIZE + x : null;
}

export function courseOf(
  heightAt: (x: number, z: number) => number,
  waterline: number,
  pace: number,
): Course {
  const cells = COURSE_SIZE ** 2;
  const wet = new Uint8Array(cells);
  const depth = new Float32Array(cells);
  const left = new Float32Array(cells).fill(Infinity);
  const queue: number[] = [];
  for (let cell = 0; cell < cells; cell++) {
    const x = middle(cell % COURSE_SIZE);
    const z = middle(Math.floor(cell / COURSE_SIZE));
    depth[cell] = waterline - heightAt(x, z);
    wet[cell] = depth[cell]! > 0 ? 1 : 0;
    if (!wet[cell] || x < MOUTH.x || Math.abs(z - MOUTH.z) > MOUTH.half) continue;
    left[cell] = 0;
    queue.push(cell);
  }
  for (const cell of queue)
    for (const { dx, dz } of NEIGHBOURS) {
      const next = nextTo(cell, dx, dz);
      if (next === null || !wet[next]) continue;
      const long = left[cell]! + CELL * Math.hypot(dx, dz);
      if (long >= left[next]! - 1e-4) continue;
      left[next] = long;
      queue.push(next);
    }

  const flow = new Float32Array(cells * 2);
  const known = new Uint8Array(cells);
  for (let cell = 0; cell < cells; cell++) {
    if (left[cell] === Infinity) continue;
    let [fx, fz] = [0, 0];
    for (let dz = -REACH; dz <= REACH; dz++)
      for (let dx = -REACH; dx <= REACH; dx++) {
        const next = nextTo(cell, dx, dz);
        if (next === null || left[next] === Infinity || next === cell) continue;
        const drop = (left[cell]! - left[next]!) / (dx * dx + dz * dz);
        fx += drop * dx;
        fz += drop * dz;
      }
    if (left[cell] === 0) [fx, fz] = [1, 0];
    const speed = pace * (0.35 + 0.65 * Math.min(1, depth[cell]! / DEEP));
    const long = Math.hypot(fx, fz) || 1;
    flow[cell * 2] = (fx / long) * speed;
    flow[cell * 2 + 1] = (fz / long) * speed;
    known[cell] = 1;
  }
  for (let ring = 0; ring < SPREAD; ring++) {
    const before = known.slice();
    for (let cell = 0; cell < cells; cell++) {
      if (before[cell]) continue;
      const beside = NEIGHBOURS.map(({ dx, dz }) => nextTo(cell, dx, dz)).filter(
        (next) => next !== null && before[next],
      ) as number[];
      if (beside.length === 0) continue;
      for (const axis of [0, 1])
        flow[cell * 2 + axis] =
          beside.reduce((sum, next) => sum + flow[next * 2 + axis]!, 0) / beside.length;
      known[cell] = 1;
    }
  }
  const isWet = (x: number, z: number) => left[cellOf(x, z)]! < Infinity;
  return {
    isWet,
    isMouth: (x, z) => left[cellOf(x, z)] === 0,
    leftAt: (x, z) => left[cellOf(x, z)]!,
    flowAt: (x, z) => {
      const cell = cellOf(x, z);
      return [flow[cell * 2]!, flow[cell * 2 + 1]!];
    },
    onward: (x, z) => {
      let best = cellOf(x, z);
      for (const { dx, dz } of NEIGHBOURS) {
        const next = nextTo(cellOf(x, z), dx, dz);
        if (next !== null && left[next]! < left[best]!) best = next;
      }
      return { x: middle(best % COURSE_SIZE), z: middle(Math.floor(best / COURSE_SIZE)) };
    },
    waterNear: (x, z) => {
      if (isWet(x, z)) return { x, z };
      const [lineX, lineZ] = [x, z].map((at) => Math.round(at / SQUARE) * SQUARE) as [
        number,
        number,
      ];
      const ways = [
        { x: lineX, z },
        { x, z: lineZ },
        { x: lineX, z: lineZ },
      ];
      const far = (spot: Spot) => Math.hypot(spot.x - x, spot.z - z);
      ways.sort((a, b) => far(a) - far(b));
      return ways.find((spot) => isWet(spot.x, spot.z)) ?? null;
    },
  };
}
