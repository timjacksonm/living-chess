import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { squareCenter } from "./board/squares.ts";
import { type Shot, planFlight } from "./flight.ts";
import { isClear } from "./render/clearing.ts";

type Point = [number, number, number];
const shot = (cam: Point, at: Point): Shot => ({
  cam: new THREE.Vector3(...cam),
  at: new THREE.Vector3(...at),
});
const STARTS: [string, Point, Point][] = [
  ["the title", [-1.6, 1.5, 2.2], [2.4, 1.1, 7]],
  ["the title of the other side", [3.6, 1.5, -2.2], [-0.4, 1.1, -7]],
  ["the chair", [0, 23, 15], [0, 0, 0.1]],
  ["behind a team", [3.6, 3.4, 13.6], [0.4, 0.5, 0]],
  ["behind the other team", [-3.6, 3.4, -13.6], [-0.4, 0.5, 0]],
  ["the side", [19, 9.5, 2.4], [0, 0, 0]],
  ["above", [0, 34, 1.4], [0, 0, 0]],
];
const TALLEST = 2.6;
const HOMES = Array.from({ length: 64 }, (_, square) => square)
  .filter((square) => square < 16 || square > 47)
  .map(squareCenter);

function frames(from: Shot, facing: 1 | -1, seat: Shot) {
  const { length, follow } = planFlight(from, facing, seat);
  return Array.from({ length: Math.ceil(length * 60) + 1 }, (_, frame) => {
    const here = shot([0, 0, 0], [0, 0, 0]);
    follow(frame / 60, here);
    return here;
  });
}

describe.each([1, -1] as const)("the flight over the board, facing %i", (facing) => {
  const seat = shot([0, 23, 15 * facing], [0, 0, 0.1 * facing]);

  it.each(STARTS)("goes from %s to the seat without a jump", (_, cam, at) => {
    const from = shot(cam, at);
    const film = frames(from, facing, seat);
    const [first, last] = [film[0], film.at(-1)];
    expect(first?.cam.distanceTo(from.cam)).toBeLessThan(0.01);
    expect(first?.at.distanceTo(from.at)).toBeLessThan(0.01);
    expect(last?.cam.distanceTo(seat.cam)).toBeLessThan(0.01);
    expect(last?.at.distanceTo(seat.at)).toBeLessThan(0.01);
    const seen = new THREE.Vector3();
    const before = new THREE.Vector3();
    for (const [frame, { cam: eye, at: aim }] of film.entries()) {
      seen.copy(aim).sub(eye).normalize();
      if (frame > 0) {
        expect(eye.distanceTo(film[frame - 1]?.cam ?? eye)).toBeLessThan(0.3);
        expect(seen.angleTo(before)).toBeLessThan(0.05);
      }
      before.copy(seen);
    }
  });

  it.each(STARTS)("keeps clear of the animals, the ground and the trees from %s", (_, cam, at) => {
    for (const { cam: eye } of frames(shot(cam, at), facing, seat)) {
      expect(eye.y).toBeGreaterThan(1.1);
      expect(isClear(eye)).toBe(true);
      for (const { x, z } of HOMES)
        expect(Math.hypot(eye.x - x, Math.max(0, eye.y - TALLEST), eye.z - z)).toBeGreaterThan(2.2);
    }
  });
});
