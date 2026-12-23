import {
  ALIGNED,
  BISHOP,
  BLACK,
  DIRECTIONS,
  FIRST_DIAGONAL,
  KING,
  KING_LEAPS,
  KNIGHT,
  KNIGHT_LEAPS,
  PAWN,
  QUEEN,
  RAY_LENGTH,
  ROOK,
  WHITE,
  squareName,
  squareNamed,
} from "./geometry.ts";
import { seededBits } from "./random.ts";

export { squareName, squareNamed } from "./geometry.ts";

export type Side = "white" | "black";
export type PieceKind = "pawn" | "knight" | "bishop" | "rook" | "queen" | "king";
export type PromotionKind = "knight" | "bishop" | "rook" | "queen";
export type DrawReason = "fifty-moves" | "repetition" | "material";

export interface Piece {
  readonly side: Side;
  readonly kind: PieceKind;
}

export interface PlacedPiece extends Piece {
  readonly square: number;
}

export interface MoveChoice {
  readonly from: number;
  readonly to: number;
  readonly promotion?: PromotionKind | null;
}

export interface Move extends MoveChoice {
  readonly side: Side;
  readonly piece: PieceKind;
  readonly captured: PieceKind | null;
  readonly capturedSquare: number | null;
  readonly promotion: PromotionKind | null;
  readonly castling: { readonly rookFrom: number; readonly rookTo: number } | null;
  readonly check: boolean;
  readonly checkmate: boolean;
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const KINDS: readonly PieceKind[] = ["pawn", "knight", "bishop", "rook", "queen", "king"];

const LETTERS = ".PNBRQK..pnbrqk";
const CASTLE_LETTERS = "KQkq";
const CASTLE_HOMES = [
  { king: 60, rook: 63, side: WHITE },
  { king: 60, rook: 56, side: WHITE },
  { king: 4, rook: 7, side: BLACK },
  { king: 4, rook: 0, side: BLACK },
] as const;

const DOUBLE_PUSH = 1;
const EN_PASSANT = 2;
const CASTLE = 3;
const MAX_PLIES = 16384;
export const MOVE_SPACE = 256;

const RIGHTS_KEPT = new Uint8Array(64).fill(15);
RIGHTS_KEPT[60] = 12;
RIGHTS_KEPT[63] = 14;
RIGHTS_KEPT[56] = 13;
RIGHTS_KEPT[4] = 3;
RIGHTS_KEPT[7] = 11;
RIGHTS_KEPT[0] = 7;

const nextKey = seededBits(0x6a09e667);
const keys = (count: number) => Int32Array.from({ length: count }, nextKey);
const PIECE_LOW = keys(1024);
const PIECE_HIGH = keys(1024);
const CASTLE_LOW = keys(16);
const CASTLE_HIGH = keys(16);
const FILE_LOW = keys(8);
const FILE_HIGH = keys(8);
const TURN_LOW = nextKey();
const TURN_HIGH = nextKey();

export const moveFrom = (code: number) => code & 63;
export const moveTo = (code: number) => (code >> 6) & 63;
export const movePromotion = (code: number) => (code >> 12) & 7;
export const isEnPassant = (code: number) => code >> 15 === EN_PASSANT;
export const isCastle = (code: number) => code >> 15 === CASTLE;

export function kindName(kind: number): PieceKind {
  const name = KINDS[kind - 1];
  if (!name) throw new Error(`No piece kind ${kind}`);
  return name;
}

export class Position {
  readonly board = new Uint8Array(64);
  readonly squares = new Uint8Array(32);
  readonly counts = new Uint8Array(2);
  readonly kings = new Uint8Array(2);
  side = WHITE;
  castling = 0;
  enPassant = -1;
  halfmoves = 0;
  fullmoves = 1;
  hashLow = 0;
  hashHigh = 0;
  ply = 0;

  private readonly slots = new Uint8Array(64);
  private readonly pastMoves = new Int32Array(MAX_PLIES);
  private readonly pastCaptures = new Uint8Array(MAX_PLIES);
  private readonly pastSlots = new Uint8Array(MAX_PLIES);
  private readonly pastCastling = new Uint8Array(MAX_PLIES);
  private readonly pastEnPassant = new Int8Array(MAX_PLIES);
  private readonly pastHalfmoves = new Uint16Array(MAX_PLIES);
  private readonly pastLow = new Int32Array(MAX_PLIES);
  private readonly pastHigh = new Int32Array(MAX_PLIES);
  private readonly scratch = new Int32Array(MOVE_SPACE);

  constructor(fen: string = START_FEN) {
    const [placement = "", turn = "", rights = "-", target = "-", half = "0", full = "1"] = fen
      .trim()
      .split(/\s+/);
    this.readPlacement(placement);
    if (turn !== "w" && turn !== "b") throw new Error(`FEN has no side to move: ${fen}`);
    this.side = turn === "w" ? WHITE : BLACK;
    if (!/^(-|[KQkq]{1,4})$/.test(rights)) throw new Error(`FEN has bad castling rights: ${fen}`);
    CASTLE_HOMES.forEach(({ king, rook, side }, right) => {
      const atHome =
        this.board[king] === (KING | (side << 3)) && this.board[rook] === (ROOK | (side << 3));
      if (rights.includes(CASTLE_LETTERS.charAt(right)) && atHome) this.castling |= 1 << right;
    });
    if (!/^\d+$/.test(half) || !/^\d+$/.test(full)) throw new Error(`FEN has bad clocks: ${fen}`);
    this.halfmoves = Math.min(Number(half), 100);
    this.fullmoves = Math.max(1, Number(full));
    if (this.attacked(this.kings[this.side ^ 1]!, this.side)) {
      throw new Error(`The side that just moved is in check: ${fen}`);
    }
    if (target !== "-") this.readEnPassant(squareNamed(target));
    this.hashEverything();
  }

  private readPlacement(placement: string): void {
    const rows = placement.split("/");
    if (rows.length !== 8) throw new Error(`FEN needs eight ranks: ${placement}`);
    const kingCounts = [0, 0];
    rows.forEach((text, row) => {
      let file = 0;
      for (const letter of text) {
        if (letter >= "1" && letter <= "8") {
          file += Number(letter);
          continue;
        }
        const piece = letter === "." ? -1 : LETTERS.indexOf(letter);
        if (piece < 0 || file > 7) throw new Error(`FEN has a bad rank: ${text}`);
        const kind = piece & 7;
        const side = piece >> 3;
        if (kind === PAWN && (row === 0 || row === 7)) throw new Error("FEN has a pawn at the end");
        if (kind === KING) kingCounts[side]!++;
        if (this.counts[side] === 16) throw new Error("FEN has too many pieces on one side");
        this.place(row * 8 + file, piece);
        file++;
      }
      if (file !== 8) throw new Error(`FEN has a bad rank: ${text}`);
    });
    if (kingCounts[0] !== 1 || kingCounts[1] !== 1) throw new Error("Each side needs one king");
  }

  private readEnPassant(target: number): void {
    const behind = this.side === WHITE ? 8 : -8;
    const fits =
      target >> 3 === (this.side === WHITE ? 2 : 5) &&
      this.board[target] === 0 &&
      this.board[target - behind] === 0 &&
      this.board[target + behind] === (PAWN | ((this.side ^ 1) << 3));
    if (fits && this.canTakeEnPassant(target)) this.enPassant = target;
  }

  private place(square: number, piece: number): void {
    const side = piece >> 3;
    const slot = this.counts[side]!;
    this.board[square] = piece;
    this.slots[square] = slot;
    this.squares[side * 16 + slot] = square;
    this.counts[side] = slot + 1;
    if ((piece & 7) === KING) this.kings[side] = square;
  }

  private hashEverything(): void {
    let low = CASTLE_LOW[this.castling]!;
    let high = CASTLE_HIGH[this.castling]!;
    for (let square = 0; square < 64; square++) {
      const piece = this.board[square]!;
      if (piece === 0) continue;
      low ^= PIECE_LOW[piece * 64 + square]!;
      high ^= PIECE_HIGH[piece * 64 + square]!;
    }
    if (this.enPassant >= 0) {
      low ^= FILE_LOW[this.enPassant & 7]!;
      high ^= FILE_HIGH[this.enPassant & 7]!;
    }
    if (this.side === BLACK) {
      low ^= TURN_LOW;
      high ^= TURN_HIGH;
    }
    this.hashLow = low;
    this.hashHigh = high;
  }

  toFen(): string {
    const rows: string[] = [];
    for (let row = 0; row < 8; row++) {
      let text = "";
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const piece = this.board[row * 8 + file]!;
        if (piece === 0) {
          empty++;
          continue;
        }
        if (empty > 0) text += String(empty);
        empty = 0;
        text += LETTERS.charAt(piece);
      }
      rows.push(empty > 0 ? text + String(empty) : text);
    }
    const rights = [...CASTLE_LETTERS].filter((_, right) => this.castling & (1 << right)).join("");
    return [
      rows.join("/"),
      this.side === WHITE ? "w" : "b",
      rights || "-",
      this.enPassant < 0 ? "-" : squareName(this.enPassant),
      this.halfmoves,
      this.fullmoves,
    ].join(" ");
  }

  get turn(): Side {
    return this.side === WHITE ? "white" : "black";
  }

  pieceAt(square: number): Piece | null {
    const piece = this.board[square];
    if (!piece) return null;
    return { side: piece >> 3 === WHITE ? "white" : "black", kind: kindName(piece & 7) };
  }

  pieces(): PlacedPiece[] {
    const placed: PlacedPiece[] = [];
    for (let square = 0; square < 64; square++) {
      const piece = this.pieceAt(square);
      if (piece) placed.push({ square, ...piece });
    }
    return placed;
  }

  attacked(square: number, by: number): boolean {
    const { board } = this;
    const file = square & 7;
    const owner = by << 3;
    if (by === WHITE) {
      if (square < 56) {
        if (file > 0 && board[square + 7] === PAWN) return true;
        if (file < 7 && board[square + 9] === PAWN) return true;
      }
    } else if (square > 7) {
      if (file < 7 && board[square - 7] === (PAWN | 8)) return true;
      if (file > 0 && board[square - 9] === (PAWN | 8)) return true;
    }
    const base = square << 3;
    const knight = KNIGHT | owner;
    for (let i = KNIGHT_LEAPS.counts[square]! - 1; i >= 0; i--) {
      if (board[KNIGHT_LEAPS.targets[base + i]!] === knight) return true;
    }
    const queen = QUEEN | owner;
    const king = KING | owner;
    for (let direction = 0; direction < 8; direction++) {
      const length = RAY_LENGTH[base + direction]!;
      const step = DIRECTIONS[direction]!;
      const slider = (direction < FIRST_DIAGONAL ? ROOK : BISHOP) | owner;
      let at = square;
      for (let distance = 1; distance <= length; distance++) {
        at += step;
        const piece = board[at]!;
        if (piece === 0) continue;
        if (piece === slider || piece === queen || (distance === 1 && piece === king)) return true;
        break;
      }
    }
    return false;
  }

  inCheck(): boolean {
    return this.attacked(this.kings[this.side]!, this.side ^ 1);
  }

  private canTakeEnPassant(target: number): boolean {
    const { board, side } = this;
    const file = target & 7;
    const behind = side === WHITE ? 8 : -8;
    const victim = target + behind;
    const pawn = PAWN | (side << 3);
    for (const offset of [-1, 1]) {
      if (file + offset < 0 || file + offset > 7) continue;
      const from = victim + offset;
      if (board[from] !== pawn) continue;
      const taken = board[victim]!;
      board[from] = 0;
      board[victim] = 0;
      board[target] = pawn;
      const exposed = this.attacked(this.kings[side]!, side ^ 1);
      board[from] = pawn;
      board[victim] = taken;
      board[target] = 0;
      if (!exposed) return true;
    }
    return false;
  }

  generate(out: Int32Array, start: number, noisyOnly = false): number {
    const { board, side } = this;
    let end = start;
    const enemy = side ^ 1;
    const first = side * 16;
    const last = first + this.counts[side]!;
    for (let i = first; i < last; i++) {
      const from = this.squares[i]!;
      const kind = board[from]! & 7;
      if (kind === PAWN) {
        end = this.generatePawn(from, out, end, noisyOnly);
        continue;
      }
      const base = from << 3;
      if (kind === KNIGHT || kind === KING) {
        const { targets, counts } = kind === KNIGHT ? KNIGHT_LEAPS : KING_LEAPS;
        const count = counts[from]!;
        for (let leap = 0; leap < count; leap++) {
          const to = targets[base + leap]!;
          const piece = board[to]!;
          if (piece === 0 ? !noisyOnly : piece >> 3 === enemy) out[end++] = from | (to << 6);
        }
        continue;
      }
      const lastDirection = kind === ROOK ? FIRST_DIAGONAL : 8;
      for (
        let direction = kind === BISHOP ? FIRST_DIAGONAL : 0;
        direction < lastDirection;
        direction++
      ) {
        const step = DIRECTIONS[direction]!;
        let to = from;
        for (let left = RAY_LENGTH[base + direction]!; left > 0; left--) {
          to += step;
          const piece = board[to]!;
          if (piece === 0) {
            if (!noisyOnly) out[end++] = from | (to << 6);
            continue;
          }
          if (piece >> 3 === enemy) out[end++] = from | (to << 6);
          break;
        }
      }
    }
    return noisyOnly || this.castling === 0 ? end : this.generateCastling(out, end);
  }

  private generatePawn(from: number, out: Int32Array, start: number, noisyOnly: boolean): number {
    const { board, side } = this;
    const forward = side === WHITE ? -8 : 8;
    const row = from >> 3;
    const file = from & 7;
    const promoting = row === (side === WHITE ? 1 : 6);
    let end = start;
    const ahead = from + forward;
    if (board[ahead] === 0) {
      if (promoting) {
        end = this.pushPromotions(from, ahead, out, end, noisyOnly);
      } else if (!noisyOnly) {
        out[end++] = from | (ahead << 6);
        const twoAhead = ahead + forward;
        if (row === (side === WHITE ? 6 : 1) && board[twoAhead] === 0) {
          out[end++] = from | (twoAhead << 6) | (DOUBLE_PUSH << 15);
        }
      }
    }
    for (let offset = -1; offset <= 1; offset += 2) {
      if (file + offset < 0 || file + offset > 7) continue;
      const to = ahead + offset;
      const piece = board[to]!;
      if (piece !== 0 && piece >> 3 !== side) {
        if (promoting) end = this.pushPromotions(from, to, out, end, noisyOnly);
        else out[end++] = from | (to << 6);
      } else if (to === this.enPassant) {
        out[end++] = from | (to << 6) | (EN_PASSANT << 15);
      }
    }
    return end;
  }

  private pushPromotions(
    from: number,
    to: number,
    out: Int32Array,
    start: number,
    queenOnly: boolean,
  ): number {
    let end = start;
    const code = from | (to << 6);
    out[end++] = code | (QUEEN << 12);
    if (queenOnly) return end;
    out[end++] = code | (KNIGHT << 12);
    out[end++] = code | (ROOK << 12);
    out[end++] = code | (BISHOP << 12);
    return end;
  }

  private generateCastling(out: Int32Array, start: number): number {
    const { board, side } = this;
    const rights = side === WHITE ? this.castling & 3 : this.castling >> 2;
    if (rights === 0) return start;
    let end = start;
    const king = this.kings[side]!;
    const enemy = side ^ 1;
    if (this.attacked(king, enemy)) return end;
    const code = king | (CASTLE << 15);
    if (rights & 1 && !board[king + 1] && !board[king + 2] && !this.attacked(king + 1, enemy)) {
      out[end++] = code | ((king + 2) << 6);
    }
    if (
      rights & 2 &&
      !board[king - 1] &&
      !board[king - 2] &&
      !board[king - 3] &&
      !this.attacked(king - 1, enemy)
    ) {
      out[end++] = code | ((king - 2) << 6);
    }
    return end;
  }

  make(code: number): void {
    const { board, side, ply, slots, squares, counts } = this;
    const from = code & 63;
    const to = (code >> 6) & 63;
    const promotion = (code >> 12) & 7;
    const flag = code >> 15;
    const enemy = side ^ 1;
    const piece = board[from]!;
    const victimSquare = flag === EN_PASSANT ? to + (side === WHITE ? 8 : -8) : to;
    const victim = board[victimSquare]!;
    let low = this.hashLow;
    let high = this.hashHigh;

    this.pastMoves[ply] = code;
    this.pastCaptures[ply] = victim;
    this.pastCastling[ply] = this.castling;
    this.pastEnPassant[ply] = this.enPassant;
    this.pastHalfmoves[ply] = this.halfmoves;
    this.pastLow[ply] = low;
    this.pastHigh[ply] = high;
    this.ply = ply + 1;

    if (victim !== 0) {
      const slot = slots[victimSquare]!;
      const last = counts[enemy]! - 1;
      const moved = squares[enemy * 16 + last]!;
      squares[enemy * 16 + slot] = moved;
      slots[moved] = slot;
      counts[enemy] = last;
      this.pastSlots[ply] = slot;
      board[victimSquare] = 0;
      low ^= PIECE_LOW[victim * 64 + victimSquare]!;
      high ^= PIECE_HIGH[victim * 64 + victimSquare]!;
    }

    const landed = promotion === 0 ? piece : promotion | (side << 3);
    board[from] = 0;
    board[to] = landed;
    const slot = slots[from]!;
    slots[to] = slot;
    squares[side * 16 + slot] = to;
    low ^= PIECE_LOW[piece * 64 + from]! ^ PIECE_LOW[landed * 64 + to]!;
    high ^= PIECE_HIGH[piece * 64 + from]! ^ PIECE_HIGH[landed * 64 + to]!;
    if ((piece & 7) === KING) this.kings[side] = to;

    if (flag === CASTLE) {
      const rookFrom = to > from ? from + 3 : from - 4;
      const rookTo = to > from ? from + 1 : from - 1;
      this.shiftRook(rookFrom, rookTo);
      const rook = board[rookTo]!;
      low ^= PIECE_LOW[rook * 64 + rookFrom]! ^ PIECE_LOW[rook * 64 + rookTo]!;
      high ^= PIECE_HIGH[rook * 64 + rookFrom]! ^ PIECE_HIGH[rook * 64 + rookTo]!;
    }

    const castling = this.castling & RIGHTS_KEPT[from]! & RIGHTS_KEPT[to]!;
    if (castling !== this.castling) {
      low ^= CASTLE_LOW[this.castling]! ^ CASTLE_LOW[castling]!;
      high ^= CASTLE_HIGH[this.castling]! ^ CASTLE_HIGH[castling]!;
      this.castling = castling;
    }

    if (this.enPassant >= 0) {
      low ^= FILE_LOW[this.enPassant & 7]!;
      high ^= FILE_HIGH[this.enPassant & 7]!;
      this.enPassant = -1;
    }
    this.halfmoves = victim !== 0 || (piece & 7) === PAWN ? 0 : this.halfmoves + 1;
    if (side === BLACK) this.fullmoves++;
    this.side = enemy;
    if (flag === DOUBLE_PUSH) {
      const target = (from + to) >> 1;
      if (this.canTakeEnPassant(target)) {
        this.enPassant = target;
        low ^= FILE_LOW[target & 7]!;
        high ^= FILE_HIGH[target & 7]!;
      }
    }
    this.hashLow = low ^ TURN_LOW;
    this.hashHigh = high ^ TURN_HIGH;
  }

  unmake(): void {
    const { board, slots, squares, counts } = this;
    const ply = this.ply - 1;
    if (ply < 0) throw new Error("There is no move to unmake");
    const code = this.pastMoves[ply]!;
    const from = code & 63;
    const to = (code >> 6) & 63;
    const flag = code >> 15;
    const enemy = this.side;
    const side = enemy ^ 1;
    this.ply = ply;
    this.side = side;
    this.restoreState(ply);
    if (side === BLACK) this.fullmoves--;

    const piece = ((code >> 12) & 7) === 0 ? board[to]! : PAWN | (side << 3);
    const slot = slots[to]!;
    board[to] = 0;
    board[from] = piece;
    slots[from] = slot;
    squares[side * 16 + slot] = from;
    if ((piece & 7) === KING) this.kings[side] = from;
    if (flag === CASTLE) {
      this.shiftRook(to > from ? from + 1 : from - 1, to > from ? from + 3 : from - 4);
    }

    const victim = this.pastCaptures[ply]!;
    if (victim !== 0) {
      const victimSquare = flag === EN_PASSANT ? to + (side === WHITE ? 8 : -8) : to;
      const victimSlot = this.pastSlots[ply]!;
      const count = counts[enemy]!;
      const displaced = squares[enemy * 16 + victimSlot]!;
      if (victimSlot < count) {
        squares[enemy * 16 + count] = displaced;
        slots[displaced] = count;
      }
      squares[enemy * 16 + victimSlot] = victimSquare;
      slots[victimSquare] = victimSlot;
      counts[enemy] = count + 1;
      board[victimSquare] = victim;
    }
  }

  private shiftRook(from: number, to: number): void {
    const rook = this.board[from]!;
    const slot = this.slots[from]!;
    this.board[from] = 0;
    this.board[to] = rook;
    this.slots[to] = slot;
    this.squares[(rook >> 3) * 16 + slot] = to;
  }

  private restoreState(ply: number): void {
    this.castling = this.pastCastling[ply]!;
    this.enPassant = this.pastEnPassant[ply]!;
    this.halfmoves = this.pastHalfmoves[ply]!;
    this.hashLow = this.pastLow[ply]!;
    this.hashHigh = this.pastHigh[ply]!;
  }

  pass(): void {
    const { ply } = this;
    this.pastMoves[ply] = 0;
    this.pastCaptures[ply] = 0;
    this.pastCastling[ply] = this.castling;
    this.pastEnPassant[ply] = this.enPassant;
    this.pastHalfmoves[ply] = this.halfmoves;
    this.pastLow[ply] = this.hashLow;
    this.pastHigh[ply] = this.hashHigh;
    this.ply = ply + 1;
    if (this.enPassant >= 0) {
      this.hashLow ^= FILE_LOW[this.enPassant & 7]!;
      this.hashHigh ^= FILE_HIGH[this.enPassant & 7]!;
      this.enPassant = -1;
    }
    this.hashLow ^= TURN_LOW;
    this.hashHigh ^= TURN_HIGH;
    this.halfmoves = 0;
    this.side ^= 1;
  }

  unpass(): void {
    this.ply--;
    this.side ^= 1;
    this.restoreState(this.ply);
  }

  tryMake(code: number, wasInCheck: boolean): boolean {
    const side = this.side;
    const from = code & 63;
    const king = this.kings[side]!;
    const mayExpose =
      wasInCheck || from === king || code >> 15 === EN_PASSANT || ALIGNED[king * 64 + from] === 1;
    this.make(code);
    if (mayExpose && this.attacked(this.kings[side]!, side ^ 1)) {
      this.unmake();
      return false;
    }
    return true;
  }

  legalCodes(): number[] {
    const end = this.generate(this.scratch, 0);
    const checked = this.inCheck();
    const legal: number[] = [];
    for (let i = 0; i < end; i++) {
      const code = this.scratch[i]!;
      if (!this.tryMake(code, checked)) continue;
      this.unmake();
      legal.push(code);
    }
    return legal;
  }

  hasLegalMove(): boolean {
    const end = this.generate(this.scratch, 0);
    const checked = this.inCheck();
    for (let i = 0; i < end; i++) {
      if (!this.tryMake(this.scratch[i]!, checked)) continue;
      this.unmake();
      return true;
    }
    return false;
  }

  earlierOccurrences(): number {
    let seen = 0;
    const oldest = Math.max(0, this.ply - this.halfmoves);
    for (let ply = this.ply - 4; ply >= oldest; ply -= 2) {
      if (this.pastLow[ply] === this.hashLow && this.pastHigh[ply] === this.hashHigh) seen++;
    }
    return seen;
  }

  insufficientMaterial(): boolean {
    const total = this.counts[0]! + this.counts[1]!;
    if (total === 3) {
      const first = this.counts[0] === 2 ? 0 : 16;
      const kinds = [first, first + 1].map((slot) => this.board[this.squares[slot]!]! & 7);
      if (kinds.includes(KNIGHT)) return true;
    }
    return this.onlyBishopsOfOneShade();
  }

  private onlyBishopsOfOneShade(): boolean {
    let shade = -1;
    for (let side = 0; side < 2; side++) {
      const first = side * 16;
      const last = first + this.counts[side]!;
      for (let i = first; i < last; i++) {
        const square = this.squares[i]!;
        const kind = this.board[square]! & 7;
        if (kind === KING) continue;
        if (kind !== BISHOP) return false;
        const own = ((square >> 3) + square) & 1;
        if (shade >= 0 && shade !== own) return false;
        shade = own;
      }
    }
    return true;
  }

  drawReason(): DrawReason | null {
    if (this.insufficientMaterial()) return "material";
    if (this.earlierOccurrences() >= 2) return "repetition";
    return this.halfmoves >= 100 ? "fifty-moves" : null;
  }

  describe(code: number): Move {
    const from = moveFrom(code);
    const to = moveTo(code);
    const { side } = this;
    const capturedSquare = isEnPassant(code) ? to + (side === WHITE ? 8 : -8) : to;
    const captured = this.board[capturedSquare]! & 7;
    const promotion = movePromotion(code);
    const piece = kindName(this.board[from]! & 7);
    this.make(code);
    const check = this.inCheck();
    const checkmate = check && !this.hasLegalMove();
    this.unmake();
    return {
      from,
      to,
      side: side === WHITE ? "white" : "black",
      piece,
      captured: captured === 0 ? null : kindName(captured),
      capturedSquare: captured === 0 ? null : capturedSquare,
      promotion: promotion === 0 ? null : (kindName(promotion) as PromotionKind),
      castling: isCastle(code)
        ? { rookFrom: to > from ? from + 3 : from - 4, rookTo: to > from ? from + 1 : from - 1 }
        : null,
      check,
      checkmate,
    };
  }

  legalMoves(): Move[] {
    return this.legalCodes().map((code) => this.describe(code));
  }

  codeOf(choice: MoveChoice): number {
    const promotion = choice.promotion ? KINDS.indexOf(choice.promotion) + 1 : 0;
    const wanted = choice.from | (choice.to << 6) | (promotion << 12);
    const code = this.legalCodes().find((legal) => (legal & 0x7fff) === wanted);
    if (code === undefined) {
      throw new Error(`Illegal move ${coordinates(choice)} in ${this.toFen()}`);
    }
    return code;
  }
}

export function coordinates(move: MoveChoice): string {
  const promotion = move.promotion ? LETTERS.charAt(KINDS.indexOf(move.promotion) + 9) : "";
  return squareName(move.from) + squareName(move.to) + promotion;
}

export function choiceFrom(text: string): MoveChoice {
  if (!/^[a-h][1-8][a-h][1-8][nbrq]?$/.test(text)) throw new Error(`Not a move: ${text}`);
  const kind = LETTERS.indexOf(text.charAt(4) || ".") & 7;
  return {
    from: squareNamed(text.slice(0, 2)),
    to: squareNamed(text.slice(2, 4)),
    promotion: kind === 0 ? null : (kindName(kind) as PromotionKind),
  };
}

export function toSan(position: Position, move: Move): string {
  const suffix = move.checkmate ? "#" : move.check ? "+" : "";
  if (move.castling) return (move.to > move.from ? "O-O" : "O-O-O") + suffix;
  const target = (move.captured ? "x" : "") + squareName(move.to);
  if (move.piece === "pawn") {
    const file = move.captured ? squareName(move.from).charAt(0) : "";
    const promotion = move.promotion ? "=" + LETTERS.charAt(KINDS.indexOf(move.promotion) + 1) : "";
    return file + target + promotion + suffix;
  }
  const piece = position.board[move.from];
  const rivals = position
    .legalCodes()
    .filter((code) => moveTo(code) === move.to && position.board[moveFrom(code)] === piece)
    .map(moveFrom)
    .filter((from) => from !== move.from);
  const name = squareName(move.from);
  let origin = "";
  if (rivals.length > 0) {
    if (rivals.every((from) => (from & 7) !== (move.from & 7))) origin = name.charAt(0);
    else if (rivals.every((from) => from >> 3 !== move.from >> 3)) origin = name.charAt(1);
    else origin = name;
  }
  return LETTERS.charAt(KINDS.indexOf(move.piece) + 1) + origin + target + suffix;
}

export function perft(position: Position, depth: number): number {
  if (depth === 0) return 1;
  const codes = position.legalCodes();
  if (depth === 1) return codes.length;
  let nodes = 0;
  for (const code of codes) {
    position.make(code);
    nodes += perft(position, depth - 1);
    position.unmake();
  }
  return nodes;
}
