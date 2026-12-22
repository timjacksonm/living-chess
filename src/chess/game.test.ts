import { describe, expect, it } from "vitest";
import { createGame, positionOf, restoreGame, type Game, type SavedGame } from "./game.ts";
import { START_FEN, choiceFrom, squareNamed } from "./rules.ts";

function played(game: Game, moves: string): Game {
  for (const move of moves.split(" ")) game.play(choiceFrom(move));
  return game;
}

describe("a game's end", () => {
  it("sees fool's mate and accepts no more moves", () => {
    const game = played(createGame(), "f2f3 e7e5 g2g4 d8h4");
    expect(game.status()).toEqual({ kind: "checkmate", winner: "black" });
    expect(game.history.map(({ san }) => san)).toEqual(["f3", "e5", "g4", "Qh4#"]);
    expect(game.legalMoves()).toEqual([]);
    expect(() => game.play(choiceFrom("a2a3"))).toThrow("over");
  });

  it("sees check", () => {
    const game = played(createGame(), "e2e4 f7f6 d1h5");
    expect(game.status()).toEqual({ kind: "check", turn: "black" });
  });

  it("sees stalemate", () => {
    const game = createGame("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    expect(game.status()).toEqual({ kind: "stalemate" });
  });

  it("draws on the hundredth quiet half-move, and a capture starts the count again", () => {
    const fen = "4k3/8/8/8/8/8/p7/R3K3 w - - 98 80";
    const quiet = played(createGame(fen), "e1e2 e8e7");
    expect(quiet.status()).toEqual({ kind: "draw", reason: "fifty-moves" });
    const capture = played(createGame(fen), "a1a2 e8e7");
    expect(capture.status().kind).toBe("playing");
  });

  it("lets a mate on the last move beat the fifty-move rule", () => {
    const game = played(createGame("6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 99 80"), "d1d8");
    expect(game.status()).toEqual({ kind: "checkmate", winner: "white" });
  });

  it("draws when a position comes up a third time", () => {
    const dance = "g1f3 g8f6 f3g1 f6g8";
    const game = played(createGame(), dance);
    expect(game.status().kind).toBe("playing");
    played(game, dance);
    expect(game.status()).toEqual({ kind: "draw", reason: "repetition" });
  });

  it("counts a position with other castling rights as a different one", () => {
    const game = createGame("4k3/p7/8/8/8/8/8/R3K3 w Q - 0 1");
    played(game, "a1b1 e8e7 b1a1 e7e8 a1b1 e8e7 b1a1 e7e8");
    expect(game.status().kind).toBe("playing");
    played(game, "a1b1");
    expect(game.status()).toEqual({ kind: "draw", reason: "repetition" });
  });

  it.each([
    ["4k3/8/8/8/8/8/8/4K3 w - - 0 1", true],
    ["4k3/8/8/8/8/8/8/4KN2 w - - 0 1", true],
    ["4kb2/8/8/8/8/8/8/4K3 w - - 0 1", true],
    ["2b1k3/8/8/8/8/8/8/4KB2 w - - 0 1", true],
    ["4kb2/8/8/8/8/8/8/4KB2 w - - 0 1", false],
    ["4kn2/8/8/8/8/8/8/4KN2 w - - 0 1", false],
    ["4k3/8/8/8/8/8/8/3NKN2 w - - 0 1", false],
    ["4k3/8/8/8/8/8/P7/4K3 w - - 0 1", false],
    ["4k3/8/8/8/8/8/8/R3K3 w - - 0 1", false],
  ])("judges the material of %s", (fen, drawn) => {
    const status = createGame(fen).status();
    expect(status).toEqual(
      drawn ? { kind: "draw", reason: "material" } : { kind: "playing", turn: "white" },
    );
  });
});

describe("playing on", () => {
  it("lists the moves of one square", () => {
    const game = createGame();
    expect(game.legalFrom(squareNamed("b1")).map(({ to }) => to)).toHaveLength(2);
    expect(game.legalFrom(squareNamed("b8"))).toEqual([]);
  });

  it("undoes moves, even the one that ended the game", () => {
    const game = played(createGame(), "f2f3 e7e5 g2g4 d8h4");
    expect(game.undo()?.san).toBe("Qh4#");
    expect(game.status()).toEqual({ kind: "playing", turn: "black" });
    while (game.undo());
    expect(game.fen()).toBe(START_FEN);
    expect(game.history).toEqual([]);
  });
});

describe("saving", () => {
  it("comes back from JSON with its history and repetitions", () => {
    const game = played(createGame(), "e2e4 e7e5 g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1");
    const saved = JSON.parse(JSON.stringify(game.save())) as SavedGame;
    const restored = restoreGame(saved);
    expect(restored.fen()).toBe(game.fen());
    expect(restored.history).toEqual(game.history);
    restored.play(choiceFrom("f6g8"));
    expect(restored.status()).toEqual({ kind: "draw", reason: "repetition" });
  });

  it("keeps promotions and an own start", () => {
    const game = played(createGame("4k3/P7/8/8/8/8/8/4K3 w - - 0 1"), "a7a8r e8e7");
    expect(game.save()).toEqual({
      start: "4k3/P7/8/8/8/8/8/4K3 w - - 0 1",
      moves: ["a7a8r", "e8e7"],
    });
    expect(positionOf(game.save()).toFen()).toBe(game.fen());
  });

  it("refuses a save with an illegal move", () => {
    expect(() => restoreGame({ start: START_FEN, moves: ["e2e5"] })).toThrow("Illegal move");
  });
});
