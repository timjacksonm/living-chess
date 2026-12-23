import { describe, expect, it } from "vitest";
import { type Course, routeBetween, routeThrough } from "./route.ts";

const RADIUS = 4;
const TURN = 2 * Math.PI;
const near = (a: Course, b: Course) => {
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
  expect(Math.cos(a.angle - b.angle)).toBeCloseTo(1, 9);
};
const anywhere = (): Course => ({
  x: 40 * Math.random() - 20,
  z: 40 * Math.random() - 20,
  angle: TURN * Math.random(),
});

describe("a route", () => {
  it("starts and ends where it should, facing the right way", () => {
    for (let i = 0; i < 300; i++) {
      const [from, to] = [anywhere(), anywhere()];
      const route = routeBetween(from, to, RADIUS);
      near(route.at(0), from);
      near(route.at(route.long), to);
    }
  });

  it("goes at an even pace and never turns tighter than its radius", () => {
    for (let i = 0; i < 60; i++) {
      const route = routeThrough([anywhere(), anywhere(), anywhere()], RADIUS);
      const step = 0.05;
      for (let gone = step; gone < route.long; gone += step) {
        const [before, after] = [route.at(gone - step), route.at(gone)];
        expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(step + 1e-6);
        const turned = Math.acos(Math.min(1, Math.cos(after.angle - before.angle)));
        expect(turned).toBeLessThan(step / RADIUS + 1e-6);
      }
    }
  });

  it("runs straight when nothing is in the way", () => {
    const route = routeBetween({ x: 0, z: 0, angle: 0 }, { x: 10, z: 0, angle: 0 }, RADIUS);
    expect(route.long).toBeCloseTo(10, 6);
  });
});
