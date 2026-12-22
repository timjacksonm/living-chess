import { describe, expect, it } from "vitest";
import { attackMap, attackersOf, controlMap, threats } from "./attacks.ts";
import { Position, squareNamed } from "./rules.ts";

describe("attackMap", () => {
  it("counts attackers on every square, own pieces included", () => {
    const { white, black } = attackMap(new Position());
    expect(white[squareNamed("f3")]).toBe(3);
    expect(white[squareNamed("d2")]).toBe(4);
    expect(white[squareNamed("a1")]).toBe(0);
    expect(white[squareNamed("e4")]).toBe(0);
    expect(black[squareNamed("c6")]).toBe(3);
  });

  it("agrees with the rules on which squares are attacked", () => {
    const position = new Position(
      "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    );
    const { white, black } = attackMap(position);
    for (let square = 0; square < 64; square++) {
      expect(white[square]! > 0).toBe(position.attacked(square, 0));
      expect(black[square]! > 0).toBe(position.attacked(square, 1));
    }
  });
});

describe("threats", () => {
  it("finds hanging pieces and pieces attacked by cheaper ones, and no others", () => {
    const position = new Position("4k3/8/2p5/3Q4/8/2n3r1/3P1K2/8 w - - 0 1");
    const found = Object.fromEntries(threats(position).map((threat) => [threat.square, threat]));
    expect(found[squareNamed("d5")]).toMatchObject({ attackers: 2, attackedByCheaper: true });
    expect(found[squareNamed("c3")]).toMatchObject({ undefended: false, attackedByCheaper: true });
    expect(found[squareNamed("g3")]).toMatchObject({ undefended: true, defenders: 0 });
    expect(found[squareNamed("c6")]).toMatchObject({ undefended: true, attackedByCheaper: false });
    expect(Object.keys(found)).toHaveLength(4);
  });

  it("counts a king in check", () => {
    const [king] = threats(new Position("4k3/8/8/8/8/8/8/K3R3 b - - 0 1"));
    expect(king).toMatchObject({ kind: "king", side: "black", undefended: true });
  });
});

describe("attackersOf", () => {
  it("names the enemy pieces that could take a piece, the cheapest first", () => {
    const position = new Position("4k3/8/2p5/3Q4/8/2n3r1/3P1K2/8 w - - 0 1");
    expect(attackersOf(position, squareNamed("d5"))).toEqual(["c6", "c3"].map(squareNamed));
    expect(attackersOf(position, squareNamed("d2"))).toEqual([]);
  });
});

describe("controlMap", () => {
  it("leans to each side's half and is even in the middle", () => {
    const control = controlMap(new Position());
    expect(control[squareNamed("d3")]).toBeLessThan(-0.5);
    expect(control[squareNamed("d6")]).toBeGreaterThan(0.5);
    expect(control[squareNamed("d4")]).toBeCloseTo(0);
    control.forEach((value, square) => {
      expect(Math.abs(value)).toBeLessThan(1);
      expect(value).toBeCloseTo(-control[square ^ 56]!);
    });
  });
});
