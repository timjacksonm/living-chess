import * as THREE from "three/webgpu";
import type { Beast } from "../animals/beast.ts";
import { between, ease, lerp } from "../animals/blend.ts";
import { type Spot } from "../board/paths.ts";
import { castlingRoute, lengthOf, routeOf } from "../board/routes.ts";
import { squareCenter, squaresAround } from "../board/squares.ts";
import type { Move } from "../chess/rules.ts";
import { hasRoom } from "../fights/defy.ts";
import { unitOf } from "../fights/duel.ts";
import { battle } from "../fights/index.ts";
import { type Script, buried, grown, headingTo, mourned, over, until } from "../fights/scene.ts";
import type { Blood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import { bystanders, taleOf } from "./tales.ts";
import { type Actor, type Troupe, frontOf } from "./troupe.ts";

export interface Stagecraft {
  troupe: Troupe;
  board: BoardView;
  blood: Blood;
  aside: (script: Script) => void;
  startle: (x: number, z: number) => void;
  boast: (actor: Actor, great: boolean) => void;
}

const SHADING = 0.35;
const DETOUR = 3;
const HURRY = 1.8;
const TALL = 0.26;
const STATELY = 1.05;
const TROT = 2;
const LAST_STAND = 0.6;
export const haste = ({ species }: Beast, long: number) =>
  Math.min(species.gait.dash, Math.max(1, 1 + (long - 2) / HURRY));

function* travel(beast: Beast, route: readonly Spot[], facing: number): Script {
  const goal = route.at(-1);
  if (!goal) return;
  const long = lengthOf(beast.animal.group.position, route);
  beast.walkTo(goal.x, goal.z, facing, haste(beast, long), route.slice(0, -1));
  yield* until(() => !beast.isWalking(), 4 + long * 1.6);
}

function* parade(beast: Beast, goal: Spot, facing: number): Script {
  const { act } = beast;
  const { position } = beast.animal.group;
  const long = lengthOf(position, [goal]);
  let pride = 0;
  beast.watch(null);
  beast.walkTo(goal.x, goal.z, facing, STATELY);
  yield* until(
    (dt) => {
      const homely = between(1, 2.6, lengthOf(position, [goal]));
      beast.hasten(lerp(STATELY, TROT, homely));
      pride += (1 - homely - pride) * (1 - Math.exp(-dt * 2));
      act.nod = TALL * pride;
      act.tail = 0.6 * pride;
      return !beast.isWalking();
    },
    4 + long * 1.6,
  );
  yield* over(0.5, (t) => {
    act.nod = TALL * pride * (1 - ease(t));
    act.tail = 0.6 * pride * (1 - ease(t));
  });
}

const cornersOf = (from: number, to: number) => routeOf(from, to).slice(0, -1);
const hurryOf = ({ beast }: Actor, target: Spot) =>
  haste(beast, lengthOf(beast.animal.group.position, [target]));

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
  const approach = cornersOf(move.from, move.to);
  const last = approach.at(-1);
  brace(prey, hunter);
  if (last) yield* travel(hunter.beast, approach, headingTo(last, target));
  let gone = false;
  const bury = () => {
    if (!gone) {
      const lies = lieOf(prey.beast);
      bleedOut(prey.beast, blood);
      craft.aside(buried(prey.beast, board));
      craft.startle(lies.x, lies.z);
    }
    gone = true;
    return true;
  };
  craft.startle(target.x, target.z);
  const hurry = hurryOf(hunter, target);
  const clash = { hunter: hunter.beast, prey: prey.beast, square: goal, board, blood, bury, hurry };
  const from = last ?? squareCenter(move.from);
  const others = bystanders(troupe.actors(), [hunter]);
  yield* battle(
    clash,
    taleOf({ hunter: hunter.beast, prey: prey.beast, from, square: target, home: goal, others }),
  );
  bury();
  yield* parade(hunter.beast, goal, frontOf(hunter));
  craft.boast(hunter, prey.kind !== "pawn");
}

const lieOf = (beast: Beast) =>
  beast.isDown() ? beast.limp.point("chest").clone() : beast.spot(new THREE.Vector3());
const bleedOut = (beast: Beast, blood: Blood) => {
  blood.trickle(lieOf(beast), unitOf(beast) ** 1.4);
};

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
  const approach = cornersOf(hunter.square, king.square);
  const last = approach.at(-1);
  troupe.dismiss(king);
  brace(king, hunter);
  if (last) yield* travel(hunter.beast, approach, headingTo(last, square));
  craft.startle(square.x, square.z);
  const clash = {
    hunter: hunter.beast,
    prey: king.beast,
    square,
    hurry: hurryOf(hunter, square),
    board,
    blood,
    bury: () => false,
  };
  const defiant = hasRoom(hunter.beast, king.beast) && Math.random() < LAST_STAND;
  yield* battle(clash, { defiant });
  craft.startle(square.x, square.z);
  bleedOut(king.beast, blood);
  craft.aside(mourned(king.beast, board));
  mourn(watch);
  yield* parade(hunter.beast, vigil, headingTo(vigil, square));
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
