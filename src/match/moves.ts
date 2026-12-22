import * as THREE from "three/webgpu";
import type { Beast } from "../animals/beast.ts";
import { ease } from "../animals/blend.ts";
import { type Spot } from "../board/paths.ts";
import { castlingRoute, lengthOf, routeOf } from "../board/routes.ts";
import { squareCenter, squaresAround } from "../board/squares.ts";
import type { Move } from "../chess/rules.ts";
import { fight } from "../fights/index.ts";
import { type Script, buried, grown, headingTo, mourned, over, until } from "../fights/scene.ts";
import type { Blood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import { type Actor, type Troupe, frontOf } from "./troupe.ts";

export interface Stagecraft {
  troupe: Troupe;
  board: BoardView;
  blood: Blood;
  aside: (script: Script) => void;
  startle: (x: number, z: number) => void;
  boast: (actor: Actor, great: boolean) => void;
}

const STALK = 3.6;
const SHADING = 0.35;
const DETOUR = 3;
export const haste = (long: number) => Math.min(3, Math.max(1, 1 + (long - 2) / 2.4));

function* travel(beast: Beast, route: readonly Spot[], facing: number): Script {
  const goal = route.at(-1);
  if (!goal) return;
  const long = lengthOf(beast.animal.group.position, route);
  beast.walkTo(goal.x, goal.z, facing, haste(long), route.slice(0, -1));
  yield* until(() => !beast.isWalking(), 4 + long * 1.6);
}

function approachTo(from: number, to: number): Spot[] {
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
  const goal = squareCenter(move.to);
  const route = castlingRoute(move.from, move.to);
  king.beast.walkTo(goal.x, goal.z, frontOf(king), 1.5, route.slice(0, -1));
  yield* over(0.9, () => undefined);
  if (rook) {
    rook.square = move.castling.rookTo;
    yield* travel(rook.beast, [squareCenter(rook.square)], frontOf(rook));
  }
  yield* until(() => !king.beast.isWalking(), 8);
}

function* capture(move: Move, hunter: Actor, prey: Actor, craft: Stagecraft): Script {
  const { troupe, board, blood } = craft;
  const target = squareCenter(prey.square);
  const goal = squareCenter(move.to);
  troupe.dismiss(prey);
  hunter.square = move.to;
  const approach = approachTo(move.from, move.to);
  const last = approach.at(-1);
  brace(prey, hunter);
  if (last) yield* travel(hunter.beast, approach, headingTo(last, target));
  let gone = false;
  const bury = () => {
    if (!gone) {
      craft.aside(buried(prey.beast, board));
      craft.startle(target.x, target.z);
    }
    gone = true;
    return true;
  };
  craft.startle(target.x, target.z);
  yield* fight({ hunter: hunter.beast, prey: prey.beast, square: goal, board, blood, bury });
  bury();
  yield* travel(hunter.beast, [goal], frontOf(hunter));
  craft.boast(hunter, prey.kind !== "pawn");
}

function brace(prey: Actor, hunter: Actor) {
  const { x, z } = squareCenter(prey.square);
  const at = prey.beast.spot(new THREE.Vector3());
  if (Math.hypot(at.x - x, at.z - z) > 0.05) prey.beast.walkTo(x, z, undefined, 1.4);
  prey.beast.rise();
  prey.beast.watch(hunter.beast.at("head", new THREE.Vector3()));
  hunter.beast.watch(prey.beast.at("head", new THREE.Vector3()));
}

export function vigilOf(
  hunter: Actor,
  king: Actor,
  { troupe, board: { toSun } }: Pick<Stagecraft, "troupe" | "board">,
): number {
  const post = squareCenter(hunter.square);
  const lies = squareCenter(king.square);
  const cost = (square: number) => {
    const { x, z } = squareCenter(square);
    const sunward =
      ((x - lies.x) * toSun.x + (z - lies.z) * toSun.z) / Math.hypot(x - lies.x, z - lies.z);
    return Math.hypot(x - post.x, z - post.z) + (sunward > SHADING ? DETOUR : 0);
  };
  const [nearest] = squaresAround(king.square)
    .filter((square) => square === hunter.square || !troupe.at(square))
    .sort((a, b) => cost(a) - cost(b));
  return nearest ?? hunter.square;
}

export function* execute(
  hunter: Actor,
  king: Actor,
  craft: Stagecraft,
  mourn: (vigil: number) => void,
): Script {
  const { troupe, board, blood } = craft;
  const square = squareCenter(king.square);
  const watch = vigilOf(hunter, king, craft);
  const vigil = squareCenter(watch);
  mourn(watch);
  yield* over(0.8, () => undefined);
  const approach = approachTo(hunter.square, king.square);
  const last = approach.at(-1);
  troupe.dismiss(king);
  brace(king, hunter);
  if (last) yield* travel(hunter.beast, approach, headingTo(last, square));
  craft.startle(square.x, square.z);
  yield* fight({
    hunter: hunter.beast,
    prey: king.beast,
    square,
    board,
    blood,
    bury: () => false,
  });
  craft.startle(square.x, square.z);
  craft.aside(mourned(king.beast, board));
  mourn(watch);
  yield* travel(hunter.beast, [vigil], headingTo(vigil, square));
  craft.boast(hunter, true);
}

function* promote(move: Move, pawn: Actor, craft: Stagecraft): Script {
  if (!move.promotion) return;
  const { troupe, board, aside } = craft;
  pawn.beast.sound("rustle", 0.9);
  board.thicket.raise(move.to, move.side === "black");
  pawn.beast.rise();
  yield* over(1.3, (t) => {
    pawn.beast.act.low = 0.7 * ease(t);
    pawn.beast.act.turn = 0.7 * Math.sin(t * 9) * (1 - t);
  });
  yield* until(() => board.thicket.risen() > 0.85, 4);
  troupe.dismiss(pawn);
  aside(buried(pawn.beast, board));
  yield* over(1.4, () => undefined);
  const heir = troupe.recruit({ side: move.side, kind: move.promotion, square: move.to });
  const { act } = heir.beast;
  act.low = 1;
  heir.beast.rise();
  let parted = false;
  const rising = grown(heir.beast, board);
  rising.next();
  yield* over(3.2, (t, dt) => {
    rising.next(dt);
    act.low = 1 - ease((t - 0.35) * 1.8);
    if (t > 0.4 && !parted) {
      board.thicket.part();
      heir.beast.sound("rustle", 0.7);
      parted = true;
    }
  });
  heir.beast.release();
  craft.boast(heir, true);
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
    yield* travel(actor.beast, routeOf(move.from, move.to), frontOf(actor));
  }
  if (move.promotion) yield* promote(move, actor, craft);
}
