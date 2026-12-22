import { describe, expect, it } from "vitest";
import {
  Position,
  START_FEN,
  choiceFrom,
  coordinates,
  perft,
  squareNamed,
  toSan,
  type Move,
} from "./rules.ts";

const KIWIPETE = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1";
const PERFT_POSITIONS: readonly (readonly [string, string, readonly number[]])[] = [
  ["the start", START_FEN, [20, 400, 8902, 197281]],
  ["Kiwipete", KIWIPETE, [48, 2039, 97862]],
  ["the rook endgame", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", [14, 191, 2812, 43238, 674624]],
  [
    "the promotion position",
    "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    [6, 264, 9467, 422333],
  ],
  [
    "the uncastled position",
    "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8",
    [44, 1486, 62379],
  ],
  [
    "the symmetrical position",
    "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10",
    [46, 2079, 89890],
  ],
];

function moveIn(fen: string, text: string): Move {
  const position = new Position(fen);
  return position.describe(position.codeOf(choiceFrom(text)));
}

function movesFrom(fen: string, square: string): string[] {
  return new Position(fen)
    .legalMoves()
    .filter((move) => move.from === squareNamed(square))
    .map(coordinates)
    .sort();
}

function sanOf(fen: string, text: string): string {
  return toSan(new Position(fen), moveIn(fen, text));
}

function snapshot(position: Position) {
  return {
    fen: position.toFen(),
    low: position.hashLow,
    high: position.hashHigh,
    squares: [...position.squares.slice(0, position.counts[0])].concat([
      ...position.squares.slice(16, 16 + position.counts[1]!),
    ]),
    kings: [...position.kings],
  };
}

describe("perft", () => {
  it.each(PERFT_POSITIONS)("matches the published counts from %s", (_name, fen, counts) => {
    const position = new Position(fen);
    counts.forEach((count, index) => expect(perft(position, index + 1)).toBe(count));
  });
});

describe("make and unmake", () => {
  it.each(PERFT_POSITIONS)("restores everything and hashes the same from %s", (_name, fen) => {
    const position = new Position(fen);
    const visit = (depth: number) => {
      if (depth === 0) return;
      const before = snapshot(position);
      for (const code of position.legalCodes()) {
        position.make(code);
        const fresh = new Position(position.toFen());
        if (fresh.hashLow !== position.hashLow || fresh.hashHigh !== position.hashHigh) {
          throw new Error(`The hash drifted in ${position.toFen()}`);
        }
        visit(depth - 1);
        position.unmake();
      }
      expect(snapshot(position)).toEqual(before);
    };
    visit(2);
  });

  it("restores a passed turn", () => {
    const position = new Position(KIWIPETE);
    const before = snapshot(position);
    position.pass();
    expect(position.turn).toBe("black");
    position.unpass();
    expect(snapshot(position)).toEqual(before);
  });
});

describe("FEN", () => {
  it.each(PERFT_POSITIONS)("round-trips %s", (_name, fen) => {
    expect(new Position(fen).toFen()).toBe(fen);
  });

  it("keeps an en passant square only when a pawn can really take", () => {
    const open = "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3";
    expect(new Position(open).toFen()).toBe(open);
    const idle = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";
    expect(new Position(idle).toFen()).toBe(idle.replace("e3", "-"));
  });

  it("drops castling rights without a king and rook at home", () => {
    expect(new Position("4k2r/8/8/8/8/8/8/R3K3 w KQkq - 0 1").toFen()).toContain(" w Qk ");
  });

  it.each([
    "",
    "8/8/8/8/8/8/8/8 w - - 0 1",
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN w KQkq - 0 1",
    "4k3/8/8/8/8/8/8/4K2P w - - 0 1",
    "4k3/8/8/8/8/8/8/4K3 x - - 0 1",
    "4k3/4R3/8/8/8/8/8/4K3 w - - 0 1",
  ])("rejects the broken position %j", (fen) => {
    expect(() => new Position(fen)).toThrow();
  });
});

describe("castling", () => {
  const open = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";

  it("moves the rook too, on both sides", () => {
    const short = moveIn(open, "e1g1");
    expect(short.castling).toEqual({ rookFrom: 63, rookTo: 61 });
    const long = moveIn(open.replace(" w ", " b "), "e8c8");
    expect(long.castling).toEqual({ rookFrom: 0, rookTo: 3 });
    const position = new Position(open);
    position.make(position.codeOf(choiceFrom("e1c1")));
    expect(position.toFen()).toBe("r3k2r/8/8/8/8/8/8/2KR3R b kq - 1 1");
  });

  it("is illegal out of, through or into check", () => {
    const castles = (fen: string) =>
      movesFrom(fen, "e1").filter((move) => move === "e1g1" || move === "e1c1");
    expect(castles("4k3/8/8/8/4r3/8/8/R3K2R w KQ - 0 1")).toEqual([]);
    expect(castles("4k3/8/8/8/5r2/8/8/R3K2R w KQ - 0 1")).toEqual(["e1c1"]);
    expect(castles("4k3/8/8/8/6r1/8/8/R3K2R w KQ - 0 1")).toEqual(["e1c1"]);
  });

  it("allows the rook, but not the king, to cross an attacked square", () => {
    expect(movesFrom("4k3/8/8/8/1r6/8/8/R3K3 w Q - 0 1", "e1")).toContain("e1c1");
  });

  it("loses the right when the rook is captured or moves away and back", () => {
    const position = new Position("r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1");
    for (const move of ["h8h1", "e1d2", "h1a1"]) position.make(position.codeOf(choiceFrom(move)));
    expect(position.toFen()).toContain(" w q ");
    const wander = new Position(open);
    for (const move of ["h1h2", "a8a7", "h2h1", "a7a8"]) {
      wander.make(wander.codeOf(choiceFrom(move)));
    }
    expect(wander.toFen()).toContain(" w Qk ");
  });
});

describe("en passant", () => {
  it("takes the pawn beside it", () => {
    const move = moveIn("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2", "e5d6");
    expect(move).toMatchObject({ captured: "pawn", capturedSquare: squareNamed("d5") });
  });

  it("lasts for one move only", () => {
    const position = new Position("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1");
    position.make(position.codeOf(choiceFrom("d7d5")));
    expect(position.legalMoves().map(coordinates)).toContain("e5d6");
    for (const move of ["e1e2", "e8e7"]) position.make(position.codeOf(choiceFrom(move)));
    expect(position.legalMoves().map(coordinates)).not.toContain("e5d6");
  });

  it("is illegal when both pawns leaving the rank expose the king", () => {
    expect(movesFrom("4k3/8/8/K2pP2r/8/8/8/8 w - d6 0 2", "e5")).toEqual(["e5e6"]);
  });

  it("may answer a check from the pawn that just moved", () => {
    expect(movesFrom("8/8/8/2k5/3Pp3/8/8/4K3 b - d3 0 1", "e4")).toEqual(["e4d3"]);
  });
});

describe("move data", () => {
  it("offers all four promotions", () => {
    expect(movesFrom("1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7")).toEqual([
      "a7a8b",
      "a7a8n",
      "a7a8q",
      "a7a8r",
      "a7b8b",
      "a7b8n",
      "a7b8q",
      "a7b8r",
    ]);
  });

  it("describes a quiet move in full", () => {
    expect(moveIn(START_FEN, "g1f3")).toEqual({
      from: 62,
      to: 45,
      side: "white",
      piece: "knight",
      captured: null,
      capturedSquare: null,
      promotion: null,
      castling: null,
      check: false,
      checkmate: false,
    });
  });

  it("rejects an illegal move", () => {
    const position = new Position();
    expect(() => position.codeOf(choiceFrom("e2e5"))).toThrow("Illegal move");
    expect(() => choiceFrom("e2-e4")).toThrow("Not a move");
  });
});

describe("SAN", () => {
  it.each([
    [START_FEN, "g1f3", "Nf3"],
    [START_FEN, "e2e4", "e4"],
    [KIWIPETE, "e1g1", "O-O"],
    [KIWIPETE, "e1c1", "O-O-O"],
    [KIWIPETE, "d5e6", "dxe6"],
    ["4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2", "e5d6", "exd6"],
    ["1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7b8q", "axb8=Q+"],
    ["1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7a8n", "a8=N"],
    ["4k3/8/8/8/8/8/4K3/R6R w - - 0 1", "a1d1", "Rad1"],
    ["R7/8/8/7k/8/8/4K3/R7 w - - 0 1", "a1a4", "R1a4"],
    ["8/k7/8/8/4Q2Q/8/8/K6Q w - - 0 1", "h4e1", "Qh4e1"],
    ["4k3/8/8/8/1b6/2N5/8/4K1N1 w - - 0 1", "g1e2", "Ne2"],
    ["6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", "d1d8", "Rd8#"],
    ["5k2/8/8/8/8/8/8/4K2R w K - 0 1", "e1g1", "O-O+"],
  ])("writes %s %s as %s", (fen, move, san) => {
    expect(sanOf(fen, move)).toBe(san);
  });
});
