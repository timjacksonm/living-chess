import {
  Position,
  START_FEN,
  choiceFrom,
  coordinates,
  toSan,
  type DrawReason,
  type Move,
  type MoveChoice,
  type Side,
} from "./rules.ts";

export type GameStatus =
  | { readonly kind: "playing"; readonly turn: Side }
  | { readonly kind: "check"; readonly turn: Side }
  | { readonly kind: "checkmate"; readonly winner: Side }
  | { readonly kind: "stalemate" }
  | { readonly kind: "draw"; readonly reason: DrawReason };

export interface PlayedMove extends Move {
  readonly san: string;
}

export interface SavedGame {
  readonly start: string;
  readonly moves: readonly string[];
}

export interface Game {
  readonly position: Position;
  readonly history: readonly PlayedMove[];
  readonly turn: Side;
  play(choice: MoveChoice): PlayedMove;
  undo(): PlayedMove | null;
  legalMoves(): readonly Move[];
  legalFrom(square: number): Move[];
  status(): GameStatus;
  isOver(): boolean;
  fen(): string;
  save(): SavedGame;
}

function statusOf(position: Position): GameStatus {
  const { turn } = position;
  const check = position.inCheck();
  if (!position.hasLegalMove()) {
    return check
      ? { kind: "checkmate", winner: turn === "white" ? "black" : "white" }
      : { kind: "stalemate" };
  }
  const reason = position.drawReason();
  if (reason) return { kind: "draw", reason };
  return { kind: check ? "check" : "playing", turn };
}

export function createGame(startFen: string = START_FEN): Game {
  const position = new Position(startFen);
  const start = position.toFen();
  const history: PlayedMove[] = [];
  let status = statusOf(position);
  let moves: Move[] | null = null;

  const refresh = () => {
    status = statusOf(position);
    moves = null;
  };
  const isOver = () => status.kind !== "playing" && status.kind !== "check";
  const legalMoves = () => (moves ??= isOver() ? [] : position.legalMoves());

  return {
    position,
    history,
    get turn() {
      return position.turn;
    },
    play(choice) {
      if (isOver()) throw new Error("The game is over");
      const code = position.codeOf(choice);
      const move = position.describe(code);
      const played = { ...move, san: toSan(position, move) };
      position.make(code);
      history.push(played);
      refresh();
      return played;
    },
    undo() {
      const undone = history.pop();
      if (!undone) return null;
      position.unmake();
      refresh();
      return undone;
    },
    legalMoves,
    legalFrom: (square) => legalMoves().filter((move) => move.from === square),
    status: () => status,
    isOver,
    fen: () => position.toFen(),
    save: () => ({ start, moves: history.map(coordinates) }),
  };
}

export function restoreGame(saved: SavedGame): Game {
  const game = createGame(saved.start);
  for (const move of saved.moves) game.play(choiceFrom(move));
  return game;
}

export function positionOf(source: string | SavedGame): Position {
  if (typeof source === "string") return new Position(source);
  const position = new Position(source.start);
  for (const move of source.moves) position.make(position.codeOf(choiceFrom(move)));
  return position;
}
