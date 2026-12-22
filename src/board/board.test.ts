import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { pathsApart } from "./paths.ts";
import { castlingRoute, lengthOf, routeOf } from "./routes.ts";
import { knightReach, squareCenter, squaresAround } from "./squares.ts";
import { type Body, isHidden, pickBody } from "./pick.ts";

const lion = (x: number, z: number, heading = 0, thick = 0.6): Body => {
  const end = (along: number) =>
    new THREE.Vector3(x + Math.cos(heading) * along, 1, z - Math.sin(heading) * along);
  return [{ from: end(-1), to: end(1), thick }];
};

const looking = (from: [number, number, number], at: [number, number, number]) => {
  const origin = new THREE.Vector3(...from);
  return new THREE.Ray(origin, new THREE.Vector3(...at).sub(origin).normalize());
};

describe("picking an animal", () => {
  it("takes the one in front when two overlap on screen", () => {
    const ray = looking([0, 1, 10], [0, 1, 0]);
    expect(pickBody(ray, [lion(0, -4), lion(0, 3)])).toBe(1);
    expect(pickBody(ray, [lion(0, 3), lion(0, -4)])).toBe(0);
  });

  it("feels the head and the rump, not only the middle", () => {
    for (const x of [-1, 0, 1]) {
      expect(pickBody(looking([x, 3, 8], [x, 1, 0]), [lion(0, 0)])).toBe(0);
      expect(pickBody(looking([8, 3, x], [0, 1, x]), [lion(0, 0, Math.PI / 2)])).toBe(0);
    }
  });

  it("gives a near miss of a big one to the small one right behind it", () => {
    const ray = looking([0, 1.5, 10], [0, 1.5, 0]);
    expect(pickBody(ray, [lion(0, 3, 0, 0.8), lion(0, 0, 0, 1.2)])).toBe(1);
    expect(pickBody(ray, [lion(0, 3, 0, 0.8)])).toBe(0);
  });

  it("misses the ground beside it", () => {
    expect(pickBody(looking([4, 5, 8], [3, 0, 1]), [lion(0, 0)])).toBeNull();
  });
});

describe("a line of sight", () => {
  const [near, far] = [new THREE.Vector3(0, 1, 10), new THREE.Vector3(0, 1, 0)];

  it("is blocked only by what stands between", () => {
    expect(isHidden(near, far, [lion(0, 5)])).toBe(true);
    expect(isHidden(near, far, [lion(0, -5)])).toBe(false);
    expect(isHidden(near, far, [lion(4, 5)])).toBe(false);
  });
});

describe("the squares around", () => {
  it("stay on the board", () => {
    expect(squaresAround(0).sort((a, b) => a - b)).toEqual([1, 8, 9]);
    expect(squaresAround(27)).toHaveLength(8);
  });
});

describe("two paths", () => {
  it("are zero apart when they cross", () => {
    expect(pathsApart({ x: -3, z: 0 }, { x: 3, z: 0 }, { x: 0, z: -3 }, { x: 0, z: 3 })).toBe(0);
  });

  it("measure the nearest pass by someone standing still", () => {
    const rival = { x: 1, z: -1 };
    expect(pathsApart({ x: 1, z: 3 }, { x: 1, z: -5 }, rival, rival)).toBe(0);
    expect(pathsApart({ x: 3, z: 3 }, { x: 3, z: -5 }, rival, rival)).toBeCloseTo(2);
    expect(pathsApart({ x: 1, z: 3 }, { x: 1, z: 1 }, rival, rival)).toBeCloseTo(2);
  });
});

describe("a route", () => {
  const passesNear = (from: number, route: readonly { x: number; z: number }[]) => {
    let nearest = Infinity;
    for (let square = 0; square < 64; square++) {
      const center = squareCenter(square);
      const end = route.at(-1);
      if (square === from || (end?.x === center.x && end.z === center.z)) continue;
      let last = squareCenter(from);
      for (const spot of route) {
        nearest = Math.min(nearest, pathsApart(last, spot, center, center));
        last = spot;
      }
    }
    return nearest;
  };

  it("leads a knight between the pieces, never through one", () => {
    for (let square = 0; square < 64; square++)
      for (const goal of knightReach(square))
        expect(passesNear(square, routeOf(square, goal))).toBeGreaterThan(0.95);
  });

  it("goes straight for everyone else", () => {
    expect(routeOf(52, 36)).toHaveLength(1);
    expect(routeOf(56, 7)).toHaveLength(1);
    expect(lengthOf(squareCenter(52), routeOf(52, 36))).toBe(4);
  });

  it("takes a castling king around the front of his rank", () => {
    for (const [from, to] of [
      [60, 62],
      [60, 58],
      [4, 6],
      [4, 2],
    ] as const) {
      const route = castlingRoute(from, to);
      expect(route.at(-1)).toEqual(squareCenter(to));
      expect(Math.abs(route[0]?.z ?? 0)).toBe(6);
      expect(passesNear(from, route)).toBeGreaterThan(0.95);
    }
  });
});
