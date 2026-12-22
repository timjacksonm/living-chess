import { PIECE_VALUE, evaluate } from "./evaluate.ts";
import {
  BISHOP,
  DIRECTIONS,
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
import { MOVE_SPACE, isEnPassant, type Position } from "./rules.ts";

export const MATE = 30000;
export const MATE_BOUND = MATE - 512;
const INFINITE = 32000;
const MAX_PLY = 100;
const CLOCK_INTERVAL = 1024;

const EXACT = 1;
const AT_LEAST = 2;
const AT_MOST = 3;

const HASH_MOVE_ORDER = 1 << 30;
const CAPTURE_ORDER = 1 << 28;
const KILLER_ORDER = 1 << 27;
const HISTORY_LIMIT = 1 << 20;

export interface SearchLimits {
  readonly depth?: number;
  readonly nodes?: number;
  readonly timeMs?: number;
}

export interface SearchResult {
  readonly move: number;
  readonly score: number;
  readonly depth: number;
  readonly nodes: number;
  readonly line: readonly number[];
}

export interface ScoredMove {
  readonly move: number;
  readonly score: number;
}

const REDUCTIONS = new Uint8Array(64 * 64);
for (let depth = 1; depth < 64; depth++) {
  for (let index = 1; index < 64; index++) {
    REDUCTIONS[depth * 64 + index] = Math.floor(0.7 + (Math.log(depth) * Math.log(index)) / 2.3);
  }
}

function cheapestAttacker(board: Uint8Array, target: number, side: number): number {
  const owner = side << 3;
  const file = target & 7;
  const behind = side === WHITE ? 8 : -8;
  const pawnRow = (target >> 3) + (side === WHITE ? 1 : -1);
  if (pawnRow >= 0 && pawnRow < 8) {
    if (file > 0 && board[target + behind - 1] === (PAWN | owner)) return target + behind - 1;
    if (file < 7 && board[target + behind + 1] === (PAWN | owner)) return target + behind + 1;
  }
  const base = target * 8;
  for (let i = KNIGHT_LEAPS.counts[target]! - 1; i >= 0; i--) {
    const from = KNIGHT_LEAPS.targets[base + i]!;
    if (board[from] === (KNIGHT | owner)) return from;
  }
  let best = -1;
  let bestKind = KING + 1;
  for (let direction = 0; direction < 8; direction++) {
    const step = DIRECTIONS[direction]!;
    const length = RAY_LENGTH[base + direction]!;
    let from = target;
    for (let distance = 1; distance <= length; distance++) {
      from += step;
      const piece = board[from]!;
      if (piece === 0) continue;
      if (piece >> 3 === side) {
        const kind = piece & 7;
        const reaches =
          kind === QUEEN ||
          kind === (direction < FIRST_DIAGONAL ? ROOK : BISHOP) ||
          (kind === KING && distance === 1);
        if (reaches && kind < bestKind) {
          best = from;
          bestKind = kind;
        }
      }
      break;
    }
  }
  return best;
}

function recapture(board: Uint8Array, target: number, side: number, occupant: number): number {
  const from = cheapestAttacker(board, target, side);
  if (from < 0) return 0;
  const piece = board[from]!;
  board[from] = 0;
  const gain = PIECE_VALUE[occupant]! - recapture(board, target, side ^ 1, piece & 7);
  board[from] = piece;
  return Math.max(0, gain);
}

export function exchangeValue(position: Position, move: number): number {
  const { board, side } = position;
  const from = move & 63;
  const to = (move >> 6) & 63;
  const piece = board[from]!;
  const promotion = (move >> 12) & 7;
  const victimSquare = isEnPassant(move) ? to + (side === WHITE ? 8 : -8) : to;
  const victim = board[victimSquare]!;
  const occupant = promotion === 0 ? piece & 7 : promotion;
  board[from] = 0;
  board[victimSquare] = 0;
  const reply = recapture(board, to, side ^ 1, occupant);
  board[victimSquare] = victim;
  board[from] = piece;
  const promoted = promotion === 0 ? 0 : PIECE_VALUE[promotion]! - PIECE_VALUE[PAWN]!;
  return PIECE_VALUE[victim & 7]! + promoted - reply;
}

export class Searcher {
  nodes = 0;

  private readonly mask: number;
  private readonly tableKeys: Int32Array;
  private readonly tableMoves: Int32Array;
  private readonly tableScores: Int16Array;
  private readonly tableDepths: Int8Array;
  private readonly tableBounds: Uint8Array;
  private readonly moves = new Int32Array((MAX_PLY + 2) * MOVE_SPACE);
  private readonly orders = new Int32Array((MAX_PLY + 2) * MOVE_SPACE);
  private readonly killers = new Int32Array((MAX_PLY + 2) * 2);
  private readonly history = new Int32Array(2 * 4096);
  private position!: Position;
  private stopped = false;
  private nodeLimit = Infinity;
  private deadline = Infinity;
  private startedAt = 0;

  constructor(tableBits = 20) {
    const size = 1 << tableBits;
    this.mask = size - 1;
    this.tableKeys = new Int32Array(size);
    this.tableMoves = new Int32Array(size);
    this.tableScores = new Int16Array(size);
    this.tableDepths = new Int8Array(size);
    this.tableBounds = new Uint8Array(size);
  }

  private begin(position: Position, limits: SearchLimits): void {
    this.position = position;
    this.nodes = 0;
    this.stopped = false;
    this.nodeLimit = limits.nodes ?? Infinity;
    this.startedAt = performance.now();
    this.deadline = this.startedAt + (limits.timeMs ?? Infinity);
    this.tableBounds.fill(0);
    this.killers.fill(0);
    this.history.fill(0);
  }

  private countNode(): void {
    this.nodes++;
    if (this.nodes >= this.nodeLimit) this.stopped = true;
    else if (this.nodes % CLOCK_INTERVAL === 0 && performance.now() >= this.deadline) {
      this.stopped = true;
    }
  }

  search(position: Position, limits: SearchLimits): SearchResult {
    this.begin(position, limits);
    const roots = position.legalCodes();
    const [first] = roots;
    if (first === undefined) throw new Error("There is no legal move to search");
    this.orderRoots(roots);
    const maxDepth = Math.min(limits.depth ?? MAX_PLY, MAX_PLY - 1);
    let best = roots[0]!;
    let score = 0;
    let reached = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
      let margin = 28;
      let alpha = depth >= 5 ? Math.max(-INFINITE, score - margin) : -INFINITE;
      let beta = depth >= 5 ? Math.min(INFINITE, score + margin) : INFINITE;
      let found: ScoredMove | null = null;
      for (;;) {
        const result = this.searchRoots(roots, depth, alpha, beta);
        if (this.stopped) {
          if (result.score > alpha) found = result;
          break;
        }
        margin *= 3;
        if (result.score <= alpha && alpha > -INFINITE) {
          alpha = Math.max(-INFINITE, margin > 700 ? -INFINITE : result.score - margin);
        } else if (result.score >= beta && beta < INFINITE) {
          best = result.move;
          beta = Math.min(INFINITE, margin > 700 ? INFINITE : result.score + margin);
        } else {
          found = result;
          break;
        }
      }
      if (found) {
        best = found.move;
        score = found.score;
      }
      if (this.stopped) break;
      reached = depth;
      if (Math.abs(score) > MATE_BOUND && MATE - Math.abs(score) <= depth) break;
      if (roots.length === 1 && depth >= 4 && limits.timeMs !== undefined) break;
      const spent = performance.now() - this.startedAt;
      if (limits.timeMs !== undefined && spent > limits.timeMs * 0.6) break;
    }
    return { move: best, score, depth: reached, nodes: this.nodes, line: this.lineFrom(best) };
  }

  scoreMoves(position: Position, limits: SearchLimits, span: number): ScoredMove[] {
    this.begin(position, limits);
    const roots = position.legalCodes();
    this.orderRoots(roots);
    const maxDepth = Math.min(limits.depth ?? 1, MAX_PLY - 1);
    let scored: ScoredMove[] = [];
    for (let depth = 1; depth <= maxDepth; depth++) {
      const current: ScoredMove[] = [];
      let best = -INFINITE;
      for (const move of roots) {
        position.make(move);
        const alpha = Math.max(-INFINITE, best - span);
        const score = -this.descend(depth - 1, -INFINITE, -alpha, 1, true);
        position.unmake();
        if (this.stopped) break;
        best = Math.max(best, score);
        current.push({ move, score });
      }
      if (this.stopped && scored.length > 0) break;
      scored = current.sort((a, b) => b.score - a.score);
      if (this.stopped) break;
      roots.splice(0, roots.length, ...scored.map(({ move }) => move));
    }
    return scored.length > 0 ? scored : roots.map((move) => ({ move, score: 0 }));
  }

  private orderRoots(roots: number[]): void {
    const { position } = this;
    const order = new Map(roots.map((move) => [move, exchangeValue(position, move)]));
    roots.sort((a, b) => order.get(b)! - order.get(a)!);
  }

  private searchRoots(roots: number[], depth: number, floor: number, beta: number): ScoredMove {
    const { position } = this;
    let alpha = floor;
    let best = -INFINITE;
    let bestMove = roots[0]!;
    for (let index = 0; index < roots.length; index++) {
      const move = roots[index]!;
      position.make(move);
      let score = 0;
      if (index > 0) score = -this.descend(depth - 1, -alpha - 1, -alpha, 1, true);
      if (index === 0 || (score > alpha && !this.stopped)) {
        score = -this.descend(depth - 1, -beta, -alpha, 1, true);
      }
      position.unmake();
      if (this.stopped) break;
      if (score > best) {
        best = score;
        bestMove = move;
      }
      if (score > alpha) {
        alpha = score;
        roots.splice(index, 1);
        roots.unshift(move);
      }
      if (alpha >= beta) break;
    }
    return { move: bestMove, score: best };
  }

  private descend(
    depthLeft: number,
    floor: number,
    ceiling: number,
    ply: number,
    mayPass: boolean,
  ): number {
    const { position } = this;
    if (position.insufficientMaterial() || position.earlierOccurrences() > 0) return 0;
    const inCheck = position.inCheck();
    if (position.halfmoves >= 100) {
      return inCheck && !position.hasLegalMove() ? -MATE + ply : 0;
    }
    const depth = inCheck ? depthLeft + 1 : depthLeft;
    if (depth <= 0) return this.quiesce(floor, ceiling, ply, inCheck);
    this.countNode();
    if (this.stopped) return 0;
    if (ply >= MAX_PLY) return evaluate(position);

    let alpha = Math.max(floor, -MATE + ply);
    const beta = Math.min(ceiling, MATE - ply - 1);
    if (alpha >= beta) return alpha;
    const wide = beta - alpha > 1;

    const entry = position.hashLow & this.mask;
    let hashMove = 0;
    if (this.tableBounds[entry] !== 0 && this.tableKeys[entry] === position.hashHigh) {
      hashMove = this.tableMoves[entry]!;
      if (!wide && this.tableDepths[entry]! >= depth) {
        const score = fromTable(this.tableScores[entry]!, ply);
        const bound = this.tableBounds[entry]!;
        if (
          bound === EXACT ||
          (bound === AT_LEAST && score >= beta) ||
          (bound === AT_MOST && score <= alpha)
        ) {
          return score;
        }
      }
    }

    const standing = inCheck ? -INFINITE : evaluate(position);
    if (!wide && !inCheck && Math.abs(beta) < MATE_BOUND) {
      if (depth <= 6 && standing - 85 * depth >= beta) return standing;
      if (mayPass && depth >= 3 && standing >= beta && this.hasPieces()) {
        const reduction = 3 + (depth >> 2) + Math.min(2, Math.floor((standing - beta) / 200));
        position.pass();
        const score = -this.descend(depth - 1 - reduction, -beta, -beta + 1, ply + 1, false);
        position.unpass();
        if (this.stopped) return 0;
        if (score >= beta) return score > MATE_BOUND ? beta : score;
      }
    }

    const start = ply * MOVE_SPACE;
    const end = position.generate(this.moves, start);
    this.orderMoves(start, end, ply, hashMove);
    const startAlpha = alpha;
    let best = -INFINITE;
    let bestMove = 0;
    let tried = 0;
    let quiets = 0;
    const searchDepth = hashMove === 0 && depth >= 5 ? depth - 1 : depth;
    for (let i = start; i < end; i++) {
      this.pickNext(i, end);
      const move = this.moves[i]!;
      const order = this.orders[i]!;
      const quiet = this.isQuiet(move);
      const mayPrune = !wide && !inCheck && best > -MATE_BOUND;
      if (mayPrune && quiet && searchDepth <= 4) {
        if (quiets > 4 + searchDepth * searchDepth * 2) continue;
        const hopeful = standing + 90 + 95 * searchDepth;
        if (hopeful <= alpha && tried > 0) {
          if (!position.tryMake(move, inCheck)) continue;
          const checks = position.inCheck();
          position.unmake();
          if (!checks) {
            tried++;
            quiets++;
            best = Math.max(best, hopeful);
            continue;
          }
        }
      }
      if (mayPrune && !quiet && searchDepth <= 4 && order < -searchDepth * 110) continue;
      if (!position.tryMake(move, inCheck)) continue;
      let score: number;
      if (tried === 0) {
        score = -this.descend(searchDepth - 1, -beta, -alpha, ply + 1, true);
      } else {
        let reduction = 0;
        if (searchDepth >= 3 && quiet && tried >= 3 && !inCheck) {
          reduction = REDUCTIONS[Math.min(searchDepth, 63) * 64 + Math.min(tried, 63)]!;
          if (wide) reduction--;
          if (order >= KILLER_ORDER) reduction--;
          if (order < 0) reduction++;
          if (position.inCheck()) reduction--;
          reduction = Math.max(0, Math.min(reduction, searchDepth - 2));
        }
        score = -this.descend(searchDepth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true);
        if (score > alpha && reduction > 0) {
          score = -this.descend(searchDepth - 1, -alpha - 1, -alpha, ply + 1, true);
        }
        if (score > alpha && score < beta) {
          score = -this.descend(searchDepth - 1, -beta, -alpha, ply + 1, true);
        }
      }
      position.unmake();
      if (this.stopped) return 0;
      tried++;
      if (quiet) quiets++;
      if (score > best) {
        best = score;
        bestMove = move;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (quiet) this.rewardQuiet(move, ply, searchDepth, start, i);
        break;
      }
    }
    if (tried === 0 && best === -INFINITE) return inCheck ? -MATE + ply : 0;

    if (
      this.tableBounds[entry] === 0 ||
      this.tableKeys[entry] !== position.hashHigh ||
      searchDepth >= this.tableDepths[entry]! - 2
    ) {
      this.tableKeys[entry] = position.hashHigh;
      this.tableMoves[entry] = best > startAlpha || hashMove === 0 ? bestMove : hashMove;
      this.tableScores[entry] = toTable(best, ply);
      this.tableDepths[entry] = searchDepth;
      this.tableBounds[entry] = best >= beta ? AT_LEAST : best > startAlpha ? EXACT : AT_MOST;
    }
    return best;
  }

  private quiesce(floor: number, beta: number, ply: number, inCheck: boolean): number {
    const { position } = this;
    this.countNode();
    if (this.stopped) return 0;
    if (ply >= MAX_PLY) return evaluate(position);
    let alpha = floor;
    let best = -INFINITE;
    let standing = 0;
    if (!inCheck) {
      standing = evaluate(position);
      best = standing;
      if (best >= beta) return best;
      if (best > alpha) alpha = best;
    }
    const start = ply * MOVE_SPACE;
    const end = position.generate(this.moves, start, !inCheck);
    this.orderMoves(start, end, ply, 0);
    let legal = 0;
    for (let i = start; i < end; i++) {
      this.pickNext(i, end);
      const move = this.moves[i]!;
      if (!inCheck) {
        if (this.orders[i]! < 0) break;
        const gain =
          PIECE_VALUE[position.board[(move >> 6) & 63]! & 7]! +
          (((move >> 12) & 7) === 0 ? 0 : PIECE_VALUE[QUEEN]!) +
          (isEnPassant(move) ? PIECE_VALUE[PAWN]! : 0);
        if (standing + gain + 180 <= alpha) continue;
      }
      if (!position.tryMake(move, inCheck)) continue;
      legal++;
      const score = -this.quiesce(-beta, -alpha, ply + 1, position.inCheck());
      position.unmake();
      if (this.stopped) return 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return inCheck && legal === 0 ? -MATE + ply : best;
  }

  private isQuiet(move: number): boolean {
    return (
      this.position.board[(move >> 6) & 63] === 0 && ((move >> 12) & 7) === 0 && !isEnPassant(move)
    );
  }

  private hasPieces(): boolean {
    const { board, squares, counts, side } = this.position;
    const first = side * 16;
    const last = first + counts[side]!;
    for (let i = first; i < last; i++) {
      const kind = board[squares[i]!]! & 7;
      if (kind !== PAWN && kind !== KING) return true;
    }
    return false;
  }

  private orderMoves(start: number, end: number, ply: number, hashMove: number): void {
    const { position, moves, orders, killers, history } = this;
    const { board, side } = position;
    for (let i = start; i < end; i++) {
      const move = moves[i]!;
      if (move === hashMove) {
        orders[i] = HASH_MOVE_ORDER;
        continue;
      }
      if (this.isQuiet(move)) {
        if (move === killers[ply * 2]) orders[i] = KILLER_ORDER + 1;
        else if (move === killers[ply * 2 + 1]) orders[i] = KILLER_ORDER;
        else orders[i] = history[side * 4096 + (move & 4095)]!;
        continue;
      }
      const attacker = board[move & 63]! & 7;
      const victim = isEnPassant(move) ? PAWN : board[(move >> 6) & 63]! & 7;
      const promotion = (move >> 12) & 7;
      const surelySafe = promotion === 0 && PIECE_VALUE[victim]! >= PIECE_VALUE[attacker]!;
      const exchange = surelySafe ? 0 : exchangeValue(position, move);
      orders[i] =
        exchange < 0
          ? exchange
          : CAPTURE_ORDER + PIECE_VALUE[victim]! * 16 + (promotion === QUEEN ? 9000 : 0) - attacker;
    }
  }

  private pickNext(index: number, end: number): void {
    const { moves, orders } = this;
    let best = index;
    for (let i = index + 1; i < end; i++) if (orders[i]! > orders[best]!) best = i;
    if (best === index) return;
    const move = moves[best]!;
    const order = orders[best]!;
    moves[best] = moves[index]!;
    orders[best] = orders[index]!;
    moves[index] = move;
    orders[index] = order;
  }

  private rewardQuiet(
    move: number,
    ply: number,
    depth: number,
    start: number,
    index: number,
  ): void {
    const { killers, moves } = this;
    if (killers[ply * 2] !== move) {
      killers[ply * 2 + 1] = killers[ply * 2]!;
      killers[ply * 2] = move;
    }
    const base = this.position.side * 4096;
    const reward = Math.min(depth * depth * 32, 1 << 14);
    this.nudge(base + (move & 4095), reward);
    for (let i = start; i < index; i++) {
      const other = moves[i]!;
      if (this.isQuiet(other)) this.nudge(base + (other & 4095), -reward);
    }
  }

  private nudge(key: number, amount: number): void {
    const known = this.history[key]!;
    this.history[key] = known + amount - Math.trunc((known * Math.abs(amount)) / HISTORY_LIMIT);
  }

  private lineFrom(first: number): number[] {
    const { position } = this;
    const line: number[] = [];
    let move = first;
    while (line.length < 12) {
      position.make(move);
      line.push(move);
      if (position.drawReason()) break;
      const entry = position.hashLow & this.mask;
      if (this.tableBounds[entry] === 0 || this.tableKeys[entry] !== position.hashHigh) break;
      move = this.tableMoves[entry]!;
      if (!position.legalCodes().includes(move)) break;
    }
    for (let i = 0; i < line.length; i++) position.unmake();
    return line;
  }
}

function toTable(score: number, ply: number): number {
  if (score > MATE_BOUND) return score + ply;
  return score < -MATE_BOUND ? score - ply : score;
}

function fromTable(score: number, ply: number): number {
  if (score > MATE_BOUND) return score - ply;
  return score < -MATE_BOUND ? score + ply : score;
}
