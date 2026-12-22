import {
  BISHOP,
  DIRECTIONS,
  FIRST_DIAGONAL,
  KING,
  KING_LEAPS,
  KNIGHT,
  KNIGHT_LEAPS,
  PAWN,
  RAY_LENGTH,
  ROOK,
  WHITE,
} from "./geometry.ts";
import type { PlacedPiece, Position } from "./rules.ts";

export interface AttackMap {
  readonly white: Uint8Array;
  readonly black: Uint8Array;
}

export interface Threat extends PlacedPiece {
  readonly attackers: number;
  readonly defenders: number;
  readonly undefended: boolean;
  readonly attackedByCheaper: boolean;
}

const WORTH = [0, 1, 3, 3, 5, 9, 100];
const GRIP = [0, 1, 0.8, 0.8, 0.55, 0.35, 0.3];
const OCCUPIED_GRIP = 0.6;
const CONTEST_SOFTNESS = 0.6;

type AttackVisitor = (side: number, kind: number, target: number, from: number) => void;

function visitAttacks({ board }: Position, visit: AttackVisitor): void {
  for (let from = 0; from < 64; from++) {
    const piece = board[from]!;
    if (piece === 0) continue;
    const side = piece >> 3;
    const kind = piece & 7;
    const base = from * 8;
    if (kind === PAWN) {
      const ahead = from + (side === WHITE ? -8 : 8);
      if ((from & 7) > 0) visit(side, kind, ahead - 1, from);
      if ((from & 7) < 7) visit(side, kind, ahead + 1, from);
    } else if (kind === KNIGHT || kind === KING) {
      const { targets, counts } = kind === KNIGHT ? KNIGHT_LEAPS : KING_LEAPS;
      for (let leap = 0; leap < counts[from]!; leap++)
        visit(side, kind, targets[base + leap]!, from);
    } else {
      const lastDirection = kind === ROOK ? FIRST_DIAGONAL : 8;
      for (
        let direction = kind === BISHOP ? FIRST_DIAGONAL : 0;
        direction < lastDirection;
        direction++
      ) {
        let target = from;
        for (let left = RAY_LENGTH[base + direction]!; left > 0; left--) {
          target += DIRECTIONS[direction]!;
          visit(side, kind, target, from);
          if (board[target] !== 0) break;
        }
      }
    }
  }
}

export function attackMap(position: Position): AttackMap {
  const white = new Uint8Array(64);
  const black = new Uint8Array(64);
  visitAttacks(position, (side, _kind, target) => {
    (side === WHITE ? white : black)[target]!++;
  });
  return { white, black };
}

export function threats(position: Position): Threat[] {
  const { white, black } = attackMap(position);
  const cheapest = [new Float32Array(64).fill(Infinity), new Float32Array(64).fill(Infinity)];
  visitAttacks(position, (side, kind, target) => {
    const known = cheapest[side]!;
    known[target] = Math.min(known[target]!, WORTH[kind]!);
  });
  return position.pieces().flatMap((piece) => {
    const { square } = piece;
    const own = piece.side === "white" ? white : black;
    const other = piece.side === "white" ? black : white;
    const attackers = other[square]!;
    if (attackers === 0) return [];
    const defenders = own[square]!;
    const undefended = defenders === 0 || piece.kind === "king";
    const attacker = cheapest[piece.side === "white" ? 1 : 0]![square]!;
    const attackedByCheaper = attacker < WORTH[position.board[square]! & 7]!;
    return undefended || attackedByCheaper
      ? [{ ...piece, attackers, defenders, undefended, attackedByCheaper }]
      : [];
  });
}

export function controlMap(position: Position): Float32Array {
  const grips = [new Float32Array(64), new Float32Array(64)];
  visitAttacks(position, (side, kind, target) => {
    grips[side]![target]! += GRIP[kind]!;
  });
  return Float32Array.from({ length: 64 }, (_, square) => {
    const piece = position.board[square]!;
    let white = grips[0]![square]!;
    let black = grips[1]![square]!;
    if (piece !== 0) {
      if (piece >> 3 === WHITE) white += OCCUPIED_GRIP;
      else black += OCCUPIED_GRIP;
    }
    return (black - white) / (black + white + CONTEST_SOFTNESS);
  });
}

export function attackersOf(position: Position, square: number): number[] {
  const piece = position.board[square]!;
  const found: { from: number; worth: number }[] = [];
  visitAttacks(position, (side, kind, target, from) => {
    if (target === square && side !== piece >> 3) found.push({ from, worth: WORTH[kind]! });
  });
  return found.sort((a, b) => a.worth - b.worth).map(({ from }) => from);
}
