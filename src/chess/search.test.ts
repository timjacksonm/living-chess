import { describe, expect, it } from "vitest";
import { evaluate } from "./evaluate.ts";
import { positionOf } from "./game.ts";
import { Position, START_FEN, choiceFrom, coordinates } from "./rules.ts";
import { MATE, Searcher, exchangeValue } from "./search.ts";

const searcher = new Searcher(18);

function best(fen: string, nodes = 60000) {
  const position = new Position(fen);
  const { move, score } = searcher.search(position, { nodes });
  expect(position.toFen()).toBe(fen);
  return { move: coordinates(position.describe(move)), score };
}

describe("evaluate", () => {
  it("sees a mirrored position the same way", () => {
    const fens = [
      [
        "4k3/pp3p2/2n5/8/3P4/5N2/P4PP1/2R1K3 w - - 0 1",
        "2r1k3/p4pp1/5n2/3p4/8/2N5/PP3P2/4K3 b - - 0 1",
      ],
      [START_FEN, START_FEN.replace(" w ", " b ")],
    ] as const;
    for (const [fen, mirrored] of fens) {
      expect(evaluate(new Position(fen))).toBe(evaluate(new Position(mirrored)));
    }
  });
});

describe("exchangeValue", () => {
  it.each([
    ["1k1r4/1pp4p/p7/4p3/8/P5P1/1PP4P/2K1R3 w - - 0 1", "e1e5", 100],
    ["1k1r3q/1ppn3p/p4b2/4p3/8/P2N2P1/1PP1R1BP/2K1Q3 w - - 0 1", "d3e5", -225],
    ["4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2", "e5d6", 100],
  ])("weighs the captures after %s %s", (fen, move, value) => {
    const position = new Position(fen);
    expect(exchangeValue(position, position.codeOf(choiceFrom(move)))).toBe(value);
    expect(position.toFen()).toBe(fen);
  });
});

describe("mates", () => {
  it.each([
    ["6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", 1, "d1d8"],
    ["r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1", 1, "h5f7"],
    ["7k/8/8/8/8/8/1R6/R5K1 w - - 0 1", 2, null],
    ["6rk/6pp/8/6N1/8/8/1Q6/K7 w - - 0 1", 1, "g5f7"],
    ["r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1", 3, "f6a6"],
  ])("finds the mate in %s within %i", (fen, moves, expected) => {
    const { move, score } = best(fen);
    expect(score).toBe(MATE - (moves * 2 - 1));
    if (expected) expect(move).toBe(expected);
  });

  it("sees that it is being mated", () => {
    expect(best("k7/8/1K6/8/8/8/8/7R b - - 0 1").score).toBe(-MATE + 2);
  });
});

describe("tactics", () => {
  it.each([
    ["takes a free queen", "4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1", "c3d5"],
    ["forks king and queen", "4k3/8/q7/3N4/8/8/7P/6K1 w - - 0 1", "d5c7"],
    ["skewers the rook behind the king", "8/8/r3k3/8/8/8/6K1/7R w - - 0 1", "h1h6"],
    ["wins by underpromoting", "8/5P1k/6q1/8/8/8/P7/K7 w - - 0 1", "f7f8n"],
  ])("%s", (_name, fen, expected) => {
    expect(best(fen).move).toBe(expected);
  });

  it("avoids a stalemate when winning", () => {
    const { score } = best("7k/8/5KQ1/8/8/8/8/8 w - - 0 1");
    expect(score).toBeGreaterThan(MATE - 10);
  });

  it("repeats to save a lost game and avoids repeating in a won one", () => {
    const { score } = best("6k1/6p1/8/7Q/8/8/qr6/7K w - - 0 1");
    expect(score).toBe(0);
    const winning = positionOf({
      start: "7k/8/8/8/8/8/8/KQ6 w - - 0 1",
      moves: ["b1b2", "h8g8", "b2b1", "g8h8", "b1b2", "h8g8"],
    });
    const { move } = searcher.search(winning, { nodes: 40000 });
    expect(coordinates(winning.describe(move))).not.toBe("b2b1");
  });
});

describe("limits", () => {
  it("gives the same answer for the same nodes, whatever ran before", () => {
    const run = () => searcher.search(new Position(), { nodes: 30000 });
    const first = run();
    best("7k/8/8/8/8/8/1R6/R5K1 w - - 0 1");
    expect(run()).toEqual(first);
    expect(first.nodes).toBe(30000);
  });

  it("stops on time", () => {
    const started = performance.now();
    searcher.search(new Position(), { timeMs: 100 });
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("refuses a finished game", () => {
    expect(() => best("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).toThrow("no legal move");
  });
});
