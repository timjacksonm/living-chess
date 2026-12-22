import { describe, expect, it } from "vitest";
import { evaluate } from "./evaluate.ts";
import { createGame } from "./game.ts";
import { LEVELS, chooseMove, levelNumbered } from "./levels.ts";
import { Position, type Move } from "./rules.ts";
import { Searcher } from "./search.ts";

const NODES = 2500;
const MAX_PLIES = 90;
const searcher = new Searcher(16);

function choose(position: Position, level: number, seed: number): Move {
  return chooseMove(searcher, position, levelNumbered(level), {
    seed,
    nodes: NODES,
    timeMs: Infinity,
  });
}

function share(fen: string, level: number, wanted: (move: Move) => boolean): number {
  const seeds = 60;
  let hits = 0;
  for (let seed = 0; seed < seeds; seed++) {
    if (wanted(choose(new Position(fen), level, seed))) hits++;
  }
  return hits / seeds;
}

function result(white: number, black: number, seed: number): number {
  const game = createGame();
  while (!game.isOver() && game.history.length < MAX_PLIES) {
    const level = game.turn === "white" ? white : black;
    game.play(choose(game.position, level, seed * 1000 + game.history.length));
  }
  const status = game.status();
  if (status.kind === "checkmate") return status.winner === "white" ? 1 : -1;
  if (game.isOver()) return 0;
  const lead = evaluate(game.position) * (game.turn === "white" ? 1 : -1);
  return Math.abs(lead) < 300 ? 0 : Math.sign(lead);
}

describe("the levels", () => {
  it("run from 1 to 6 and never think longer than two seconds", () => {
    expect(LEVELS.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const { timeMs } of LEVELS) expect(timeMs).toBeLessThanOrEqual(2000);
    expect(() => levelNumbered(7)).toThrow();
  });

  it.each([2, 3, 4])("level %i mostly takes a free queen and a mate in one", (level) => {
    const queen = "rnb1kbnr/pppp1ppp/8/4p1q1/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 5";
    expect(share(queen, level, (move) => move.captured === "queen")).toBeGreaterThan(0.8);
    const mate = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 20";
    expect(share(mate, level, (move) => move.checkmate)).toBeGreaterThan(0.75);
  });

  it("choose the same move for the same seed, and vary with the seed", () => {
    const moves = (level: number) =>
      [1, 1, 2, 3, 4, 5, 6, 7, 8].map((seed) => choose(new Position(), level, seed));
    for (const level of [1, 5, 6]) {
      const [first, again, ...others] = moves(level);
      expect(again).toEqual(first);
      expect(others.some(({ from, to }) => from !== first?.from || to !== first.to)).toBe(true);
    }
  });

  it.each([
    [3, 1],
    [4, 2],
    [5, 3],
    [6, 4],
  ])("level %i beats level %i", { timeout: 20000 }, (stronger, weaker) => {
    let score = 0;
    for (let seed = 0; seed < 2; seed++) {
      score += result(stronger, weaker, seed);
      score -= result(weaker, stronger, seed);
    }
    expect(score).toBeGreaterThanOrEqual(2);
  });
});
