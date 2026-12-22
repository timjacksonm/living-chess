import { describe, expect, it } from "vitest";
import { knightReach, squareAt, squareCenter } from "./squares.ts";

const named = (name: string) => (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name.charAt(0));

describe("squares", () => {
  it("finds every square from its center", () => {
    for (let square = 0; square < 64; square++) {
      const { x, z } = squareCenter(square);
      expect(squareAt(x, z)).toBe(square);
    }
  });

  it("puts a1 at the Pride's left hand", () => {
    expect(squareCenter(named("a1"))).toEqual({ x: -7, z: 7 });
  });

  it("knows what lies off the board", () => {
    expect(squareAt(8.1, 0)).toBeNull();
    expect(squareAt(0, -8.1)).toBeNull();
  });

  it("gives a knight its moves", () => {
    expect(knightReach(named("a1")).sort()).toEqual([named("b3"), named("c2")].sort());
    expect(knightReach(named("e4"))).toHaveLength(8);
  });
});
