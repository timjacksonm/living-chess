import { describe, expect, it } from "vitest";
import { type Kind, beastOn, bumpy } from "../animals/testing.ts";
import { squareCenter } from "../board/squares.ts";
import { unitOf } from "../fights/duel.ts";
import { type Scene, refugesOf, taleOf } from "./tales.ts";

const beastOf = (kind: Kind) => beastOn(bumpy, { kind }).beast;

const scene = (hunter: Kind, prey: Kind, from: number, to: number, held: number[]): Scene => ({
  hunter: beastOf(hunter),
  prey: beastOf(prey),
  from: squareCenter(from),
  square: squareCenter(to),
  home: squareCenter(to),
  others: held.map((square) => ({ at: squareCenter(square), unit: unitOf(beastOf("lion")) })),
});

describe("a refuge", () => {
  it("is on the board, away from the hunter and clear of everyone else", () => {
    const { others, square, from, ...rest } = scene("lioness", "okapi", 59, 35, [26, 20, 52]);
    const refuges = refugesOf({ others, square, from, ...rest });
    expect(refuges.length).toBeGreaterThan(5);
    for (const { x, z } of refuges) {
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(7);
      expect(Math.hypot(x - from.x, z - from.z)).toBeGreaterThan(
        Math.hypot(square.x - from.x, square.z - from.z),
      );
      for (const { at } of others) expect(Math.hypot(x - at.x, z - at.z)).toBeGreaterThan(1.6);
    }
  });

  it("does not exist in a crowd or in a corner", () => {
    const crowd = [26, 27, 28, 34, 36, 42, 44];
    expect(refugesOf(scene("lioness", "okapi", 59, 35, crowd))).toHaveLength(0);
    expect(refugesOf(scene("elephant", "lioness", 56, 0, []))).toHaveLength(0);
  });

  it("leaves the winner of an en passant a free way home", () => {
    const passing = { ...scene("meerkat", "mongoose", 28, 27, [18]), home: squareCenter(19) };
    const straight = scene("meerkat", "mongoose", 28, 27, [18]);
    const { x, z } = squareCenter(18);
    const cramped = refugesOf(straight).filter((spot) => {
      const way = { x: spot.x - passing.home.x, z: spot.z - passing.home.z };
      const far = Math.hypot(way.x, way.z);
      const along = ((x - passing.home.x) * way.x + (z - passing.home.z) * way.z) / far;
      const aside = Math.abs((x - passing.home.x) * way.z - (z - passing.home.z) * way.x) / far;
      return along > 0 && along < far && aside < 0.6;
    });
    expect(cramped.length).toBeGreaterThan(0);
    for (const spot of cramped) expect(refugesOf(passing)).not.toContainEqual(spot);
  });

  it("lets a prey without one stand its ground", () => {
    const crowded = scene("lioness", "okapi", 59, 35, [26, 27, 28, 34, 36, 42, 44]);
    for (let i = 0; i < 40; i++) expect(taleOf(crowded).refuge).toBeUndefined();
  });

  it("is not for an elephant that a meerkat bothers", () => {
    const odd = scene("meerkat", "elephant", 44, 35, []);
    for (let i = 0; i < 40; i++) expect(taleOf(odd).refuge).toBeUndefined();
  });
});
