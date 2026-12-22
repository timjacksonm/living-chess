import { describe, expect, it } from "vitest";
import { createHull } from "./hull.ts";

function ball(radius: number): Float32Array {
  const points: number[] = [];
  for (let i = 0; i <= 180; i++) {
    for (let j = 0; j < 360; j++) {
      const rise = (i / 180) * Math.PI;
      const turn = (j / 180) * Math.PI;
      points.push(
        Math.sin(rise) * Math.cos(turn) * radius,
        Math.cos(rise) * radius - 2,
        Math.sin(rise) * Math.sin(turn) * radius,
      );
    }
  }
  return new Float32Array(points);
}

describe("the camera's hull", () => {
  const hull = createHull([ball(5)], [0, -2, 0]);

  it("knows how far the rock reaches", () => {
    expect(hull.reachAt(9, -2, 0)).toBeCloseTo(5, 2);
    expect(hull.reachAt(3, 4, -7)).toBeCloseTo(5, 2);
  });

  it("pushes a point inside straight out to the margin", () => {
    const inside = { x: 1, y: -2, z: 0 };
    expect(hull.keepOut(inside, 0.5)).toBe(true);
    expect(inside.x).toBeCloseTo(5.5, 2);
    expect(inside.y).toBeCloseTo(-2, 5);
  });

  it("has no holes where the rock's points are sparse", () => {
    const sparse: number[] = [];
    for (let i = 0; i < 700; i++) {
      const y = 1 - (2 * (i + 0.5)) / 700;
      const flat = Math.sqrt(1 - y * y);
      sparse.push(Math.cos(i * 2.4) * flat * 5, y * 5 - 2, Math.sin(i * 2.4) * flat * 5);
    }
    const thin = createHull([sparse], [0, -2, 0]);
    for (const at of [
      { x: 0, y: 2, z: 0 },
      { x: 0.1, y: 1.4, z: -0.05 },
      { x: 0, y: -4, z: 0.02 },
      { x: 2, y: -1, z: 1 },
    ]) {
      expect(thin.keepOut(at, 0.5)).toBe(true);
      expect(Math.hypot(at.x, at.y + 2, at.z)).toBeCloseTo(5.5, 1);
    }
  });

  it("leaves a point outside alone", () => {
    const outside = { x: 0, y: 6, z: 3 };
    expect(hull.keepOut(outside, 0.5)).toBe(false);
    expect(outside).toEqual({ x: 0, y: 6, z: 3 });
  });
});
