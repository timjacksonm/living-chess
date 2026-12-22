import {
  BISHOP,
  DIRECTIONS,
  DISTANCE,
  FIRST_DIAGONAL,
  KING,
  KNIGHT,
  KNIGHT_LEAPS,
  PAWN,
  QUEEN,
  RAY_LENGTH,
  ROOK,
  WHITE,
} from "./geometry.ts";
import type { Position } from "./rules.ts";

export const PIECE_VALUE = Int32Array.of(0, 100, 325, 335, 500, 975, 20000);

const EARLY_VALUE = [0, 88, 330, 345, 480, 990, 0];
const LATE_VALUE = [0, 112, 305, 325, 540, 960, 0];
const PHASE = Uint8Array.of(0, 0, 1, 1, 2, 4, 0);
const FULL_PHASE = 24;
const TEMPO = 12;

const PAWN_RANK_EARLY = [0, 0, 2, 8, 20, 38, 62, 0];
const PAWN_RANK_LATE = [0, 0, 4, 12, 26, 50, 88, 0];
const KING_FILE_HOME = [20, 32, 12, -10, 0, -8, 36, 22];
const KING_RANK_EARLY = [0, -26, -50, -68, -80, -80, -80, -80];
const PASSED_EARLY = [0, 2, 6, 14, 28, 52, 88, 0];
const PASSED_LATE = [0, 8, 16, 34, 62, 108, 170, 0];

const MOBILITY_EARLY = Int8Array.of(0, 0, 4, 5, 2, 1);
const MOBILITY_LATE = Int8Array.of(0, 0, 4, 5, 4, 3);
const MOBILITY_PAR = Int8Array.of(0, 0, 4, 6, 7, 13);
const RING_WEIGHT = Uint8Array.of(0, 0, 9, 8, 11, 16);

function early(kind: number, rank: number, file: number): number {
  const middleFile = Math.min(file, 7 - file);
  const middleRank = Math.min(rank, 7 - rank);
  switch (kind) {
    case PAWN: {
      let bonus = PAWN_RANK_EARLY[rank]!;
      if (rank === 1 && middleFile === 3) bonus -= 14;
      if (rank === 2 && middleFile === 3) bonus += 6;
      if (rank === 3 || rank === 4) bonus += [-6, -4, 6, 20][middleFile]!;
      return bonus;
    }
    case KNIGHT:
      return -50 + 13 * middleFile + 12 * middleRank + (rank === 4 || rank === 5 ? 8 : 0);
    case BISHOP:
      return (
        -16 +
        5 * middleFile +
        7 * Math.min(middleRank, 2) +
        (rank === 1 && middleFile === 1 ? 12 : 0)
      );
    case ROOK:
      return 3 * middleFile + (rank === 6 ? 14 : 0) - (rank > 1 && rank < 5 ? 5 : 0);
    case QUEEN:
      return -5 + 2 * (middleFile + middleRank) - (rank > 2 ? 4 : 0);
    case KING:
      return (rank < 2 ? KING_FILE_HOME[file]! : 0) + KING_RANK_EARLY[rank]!;
    default:
      return 0;
  }
}

function late(kind: number, rank: number, file: number): number {
  const middle = Math.min(file, 7 - file) + Math.min(rank, 7 - rank);
  switch (kind) {
    case PAWN:
      return PAWN_RANK_LATE[rank]!;
    case KNIGHT:
      return -42 + 11 * middle;
    case BISHOP:
      return -14 + 5 * middle;
    case ROOK:
      return rank === 6 ? 12 : 0;
    case QUEEN:
      return -22 + 8 * middle;
    case KING:
      return -46 + 15 * middle;
    default:
      return 0;
  }
}

function pieceSquares(
  values: readonly number[],
  bonus: (kind: number, rank: number, file: number) => number,
): Int16Array {
  const table = new Int16Array(1024);
  for (let kind = PAWN; kind <= KING; kind++) {
    for (let square = 0; square < 64; square++) {
      const value = values[kind]! + bonus(kind, 7 - (square >> 3), square & 7);
      table[kind * 64 + square] = value;
      table[(kind | 8) * 64 + (square ^ 56)] = value;
    }
  }
  return table;
}

const EARLY = pieceSquares(EARLY_VALUE, early);
const LATE = pieceSquares(LATE_VALUE, late);

const pawnCount = new Uint8Array(16);
const pawnFront = new Uint8Array(16);
const pawnRear = new Uint8Array(16);
const pawnGuard = new Int32Array(128);
const danger = new Int32Array(2);
const attackersNear = new Int32Array(2);
const earlyScore = new Int32Array(2);
const lateScore = new Int32Array(2);
let stamp = 0;

function readPawns(position: Position): void {
  const { board, squares, counts } = position;
  pawnCount.fill(0);
  pawnFront.fill(0);
  pawnRear.fill(0);
  stamp = (stamp + 1) | 0;
  for (let side = 0; side < 2; side++) {
    const first = side * 16;
    const last = first + counts[side]!;
    for (let i = first; i < last; i++) {
      const square = squares[i]!;
      if ((board[square]! & 7) !== PAWN) continue;
      const file = square & 7;
      const rank = side === WHITE ? 7 - (square >> 3) : square >> 3;
      const key = side * 8 + file;
      pawnFront[key] = Math.max(pawnFront[key]!, rank);
      pawnRear[key] = pawnCount[key] === 0 ? rank : Math.min(pawnRear[key]!, rank);
      pawnCount[key]!++;
      const ahead = side * 64 + square + (side === WHITE ? -8 : 8);
      if (file > 0) pawnGuard[ahead - 1] = stamp;
      if (file < 7) pawnGuard[ahead + 1] = stamp;
    }
  }
}

function stoppedBy(enemy: number, file: number, rank: number): boolean {
  if (file < 0 || file > 7 || pawnCount[enemy * 8 + file] === 0) return false;
  return 7 - pawnRear[enemy * 8 + file]! > rank;
}

function scorePawn(position: Position, side: number, square: number): void {
  const { board, kings } = position;
  const enemy = side ^ 1;
  const file = square & 7;
  const rank = side === WHITE ? 7 - (square >> 3) : square >> 3;
  const key = side * 8 + file;
  const guarded = pawnGuard[side * 64 + square] === stamp;
  const isolated =
    (file === 0 || pawnCount[key - 1] === 0) && (file === 7 || pawnCount[key + 1] === 0);
  if (pawnCount[key]! > 1 && pawnRear[key] !== rank) {
    earlyScore[side]! -= 10;
    lateScore[side]! -= 22;
  }
  if (isolated) {
    earlyScore[side]! -= 12;
    lateScore[side]! -= 16;
  } else if (guarded) {
    earlyScore[side]! += 7;
    lateScore[side]! += 5;
  }
  const ahead = square + (side === WHITE ? -8 : 8);
  if (!guarded && !isolated && pawnGuard[enemy * 64 + ahead] === stamp) {
    earlyScore[side]! -= 7;
    lateScore[side]! -= 9;
  }
  if (
    pawnFront[key] !== rank ||
    stoppedBy(enemy, file, rank) ||
    stoppedBy(enemy, file - 1, rank) ||
    stoppedBy(enemy, file + 1, rank)
  ) {
    return;
  }
  const blocked = board[ahead] !== 0;
  const escort =
    DISTANCE[kings[enemy]! * 64 + ahead]! * 5 - DISTANCE[kings[side]! * 64 + ahead]! * 2;
  earlyScore[side]! += PASSED_EARLY[rank]!;
  lateScore[side]! +=
    (blocked ? PASSED_LATE[rank]! >> 1 : PASSED_LATE[rank]!) +
    (guarded ? 10 : 0) +
    ((escort * rank) >> 2);
}

function scoreReach(position: Position, side: number, square: number, kind: number): void {
  const { board, kings } = position;
  const enemy = side ^ 1;
  const enemyGuard = enemy * 64;
  const enemyKing = kings[enemy]! * 64;
  const base = square * 8;
  let reach = 0;
  let ring = 0;
  if (kind === KNIGHT) {
    for (let i = KNIGHT_LEAPS.counts[square]! - 1; i >= 0; i--) {
      const to = KNIGHT_LEAPS.targets[base + i]!;
      if (DISTANCE[enemyKing + to]! <= 1) ring++;
      const piece = board[to]!;
      if ((piece === 0 || piece >> 3 !== side) && pawnGuard[enemyGuard + to] !== stamp) reach++;
    }
  } else {
    const lastDirection = kind === ROOK ? FIRST_DIAGONAL : 8;
    for (
      let direction = kind === BISHOP ? FIRST_DIAGONAL : 0;
      direction < lastDirection;
      direction++
    ) {
      const step = DIRECTIONS[direction]!;
      let to = square;
      for (let left = RAY_LENGTH[base + direction]!; left > 0; left--) {
        to += step;
        if (DISTANCE[enemyKing + to]! <= 1) ring++;
        const piece = board[to]!;
        if ((piece === 0 || piece >> 3 !== side) && pawnGuard[enemyGuard + to] !== stamp) reach++;
        if (piece !== 0) break;
      }
    }
  }
  const spare = reach - MOBILITY_PAR[kind]!;
  earlyScore[side]! += spare * MOBILITY_EARLY[kind]!;
  lateScore[side]! += spare * MOBILITY_LATE[kind]!;
  if (ring > 0) {
    attackersNear[enemy]!++;
    danger[enemy]! += RING_WEIGHT[kind]! * Math.min(ring, 3);
  }
}

function scoreShelter(position: Position, side: number): void {
  const king = position.kings[side]!;
  const kingRank = side === WHITE ? 7 - (king >> 3) : king >> 3;
  const kingFile = king & 7;
  const enemy = side ^ 1;
  for (let file = Math.max(0, kingFile - 1); file <= Math.min(7, kingFile + 1); file++) {
    const key = side * 8 + file;
    if (pawnCount[key] === 0 || pawnFront[key]! < kingRank) {
      earlyScore[side]! -= pawnCount[enemy * 8 + file] === 0 ? 30 : 20;
    } else {
      earlyScore[side]! -= Math.min(3, Math.max(0, pawnRear[key]! - kingRank - 1)) * 7;
    }
  }
}

function squeezeLoneKing(position: Position): number {
  const { counts, kings } = position;
  if (counts[0] !== 1 && counts[1] !== 1) return 0;
  const hunted = kings[counts[0] === 1 ? 0 : 1]!;
  const row = hunted >> 3;
  const file = hunted & 7;
  const edge = 6 - Math.min(row, 7 - row) - Math.min(file, 7 - file);
  const squeeze = edge * 18 + (7 - DISTANCE[kings[0]! * 64 + kings[1]!]!) * 10;
  return counts[0] === 1 ? -squeeze : squeeze;
}

export function evaluate(position: Position): number {
  const { board, squares, counts } = position;
  readPawns(position);
  let phase = 0;
  for (let side = 0; side < 2; side++) {
    earlyScore[side] = 0;
    lateScore[side] = 0;
    danger[side] = 0;
    attackersNear[side] = 0;
  }
  const pawnless = [true, true];
  for (let side = 0; side < 2; side++) {
    let bishops = 0;
    const first = side * 16;
    const last = first + counts[side]!;
    for (let i = first; i < last; i++) {
      const square = squares[i]!;
      const piece = board[square]!;
      const kind = piece & 7;
      earlyScore[side]! += EARLY[piece * 64 + square]!;
      lateScore[side]! += LATE[piece * 64 + square]!;
      if (kind === PAWN) {
        pawnless[side] = false;
        scorePawn(position, side, square);
        continue;
      }
      if (kind === KING) continue;
      phase += PHASE[kind]!;
      scoreReach(position, side, square, kind);
      if (kind !== QUEEN && pawnGuard[side * 64 + square] === stamp) earlyScore[side]! += 4;
      if (pawnGuard[(side ^ 1) * 64 + square] === stamp) {
        earlyScore[side]! -= 32;
        lateScore[side]! -= 28;
      }
      if (kind === BISHOP) bishops++;
      if (kind === ROOK) {
        const file = square & 7;
        if (pawnCount[side * 8 + file] === 0) {
          earlyScore[side]! += pawnCount[(side ^ 1) * 8 + file] === 0 ? 26 : 12;
          lateScore[side]! += 8;
        }
      }
    }
    if (bishops > 1) {
      earlyScore[side]! += 28;
      lateScore[side]! += 48;
    }
  }
  for (let side = 0; side < 2; side++) {
    scoreShelter(position, side);
    if (attackersNear[side]! > 1) {
      const pressure = Math.min(danger[side]!, 130);
      earlyScore[side]! -= (pressure * pressure) >> 5;
      lateScore[side]! -= pressure >> 2;
    }
  }
  const weight = Math.min(phase, FULL_PHASE);
  const earlyLead = earlyScore[0]! - earlyScore[1]!;
  const lateLead = lateScore[0]! - lateScore[1]!;
  let lead = Math.trunc((earlyLead * weight + lateLead * (FULL_PHASE - weight)) / FULL_PHASE);
  if (pawnless[lead > 0 ? 0 : 1] && phase < 8 && Math.abs(lead) < 420) lead >>= 2;
  lead += squeezeLoneKing(position);
  return (position.side === WHITE ? lead : -lead) + TEMPO;
}
