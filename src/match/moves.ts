import type { Beast } from "../animals/beast.ts";
import { type Spot } from "../board/paths.ts";
import { castlingRoute, lengthOf, routeOf } from "../board/routes.ts";
import { squareCenter } from "../board/squares.ts";
import type { Move } from "../chess/rules.ts";
import { pounce } from "../fights/pounce.ts";
import { type Script, buried, grown, headingTo, over, until } from "../fights/scene.ts";
import type { Blood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import { type Actor, type Troupe, frontOf } from "./troupe.ts";

export interface Stagecraft {
  troupe: Troupe;
  board: BoardView;
  blood: Blood;
  aside: (script: Script) => void;
}

const STALK = 3.6;
const haste = (long: number) => Math.min(3, Math.max(1, 1 + (long - 2) / 2.4));

function* travel(beast: Beast, route: readonly Spot[], facing: number): Script {
  const goal = route.at(-1);
  if (!goal) return;
  const long = lengthOf(beast.animal.group.position, route);
  beast.walkTo(goal.x, goal.z, facing, haste(long), route.slice(0, -1));
  yield* until(() => !beast.isWalking(), 4 + long * 1.6);
}

function approachTo({ from, to }: Move): Spot[] {
  const route = routeOf(from, to);
  if (route.length > 1) return route.slice(0, -1);
  const start = squareCenter(from);
  const goal = squareCenter(to);
  const long = Math.hypot(goal.x - start.x, goal.z - start.z);
  if (long < STALK + 1) return [];
  const near = 1 - STALK / long;
  return [{ x: start.x + (goal.x - start.x) * near, z: start.z + (goal.z - start.z) * near }];
}

function* castle(move: Move, king: Actor, { troupe }: Stagecraft): Script {
  if (!move.castling) return;
  const rook = troupe.at(move.castling.rookFrom);
  king.square = move.to;
  const front = frontOf(king.side);
  const goal = squareCenter(move.to);
  const route = castlingRoute(move.from, move.to);
  king.beast.walkTo(goal.x, goal.z, front, 1.5, route.slice(0, -1));
  yield* over(0.9, () => undefined);
  if (rook) {
    rook.square = move.castling.rookTo;
    yield* travel(rook.beast, [squareCenter(rook.square)], front);
  }
  yield* until(() => !king.beast.isWalking(), 8);
}

function* capture(move: Move, hunter: Actor, prey: Actor, craft: Stagecraft): Script {
  const { troupe, board, blood } = craft;
  const target = squareCenter(prey.square);
  const goal = squareCenter(move.to);
  troupe.dismiss(prey);
  hunter.square = move.to;
  const approach = approachTo(move);
  const last = approach.at(-1);
  if (last) yield* travel(hunter.beast, approach, headingTo(last, target));
  yield* pounce({ hunter: hunter.beast, prey: prey.beast, square: goal, board, blood });
  craft.aside(buried(prey.beast, board));
  yield* travel(hunter.beast, [goal], frontOf(hunter.side));
}

function* promote(move: Move, pawn: Actor, { troupe, board, aside }: Stagecraft): Script {
  if (!move.promotion) return;
  troupe.dismiss(pawn);
  aside(buried(pawn.beast, board));
  yield* over(1.6, () => undefined);
  const heir = troupe.recruit({ side: move.side, kind: move.promotion, square: move.to });
  yield* grown(heir.beast, board);
}

export function* perform(move: Move, craft: Stagecraft): Script {
  const { troupe } = craft;
  const actor = troupe.at(move.from);
  if (!actor) throw new Error(`nobody stands on ${String(move.from)}`);
  const prey = move.capturedSquare === null ? undefined : troupe.at(move.capturedSquare);
  if (move.castling) yield* castle(move, actor, craft);
  else if (prey) yield* capture(move, actor, prey, craft);
  else {
    actor.square = move.to;
    yield* travel(actor.beast, routeOf(move.from, move.to), frontOf(actor.side));
  }
  if (move.promotion) yield* promote(move, actor, craft);
}
