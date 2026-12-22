import * as THREE from "three/webgpu";
import type { Beast } from "../animals/beast.ts";
import type { BreedName, Cast } from "../animals/cast.ts";
import { squareCenter } from "../board/squares.ts";
import type { PieceKind, PlacedPiece, Side } from "../chess/rules.ts";

export interface Actor {
  beast: Beast;
  side: Side;
  kind: PieceKind;
  square: number;
}

const BREEDS: Record<Side, Record<PieceKind, BreedName>> = {
  white: {
    king: "pride_lion",
    queen: "pride_lioness",
    rook: "pride_elephant",
    bishop: "pride_mandrill",
    knight: "pride_okapi",
    pawn: "pride_meerkat",
  },
  black: {
    king: "outcast_lion",
    queen: "outcast_lioness",
    rook: "outcast_elephant",
    bishop: "outcast_mandrill",
    knight: "outcast_okapi",
    pawn: "outcast_mongoose",
  },
};

const ASLANT: Partial<Record<PieceKind, number>> = { rook: 0.36, knight: 0.4 };

export function frontOf({ side, kind, square }: Omit<Actor, "beast">): number {
  const ahead = side === "white" ? 1 : -1;
  const inward = squareCenter(square).x < 0 ? 1 : -1;
  return ahead * (Math.PI / 2 - inward * (ASLANT[kind] ?? 0));
}

export interface Troupe {
  actors: () => readonly Actor[];
  bodies: () => Beast[];
  at: (square: number) => Actor | undefined;
  kingOf: (side: Side) => Actor | undefined;
  recruit: (piece: PlacedPiece) => Actor;
  dismiss: (actor: Actor) => void;
  match: (pieces: readonly PlacedPiece[]) => { gone: Actor[]; back: PlacedPiece[] };
  settle: () => void;
  arrange: (pieces: readonly PlacedPiece[]) => void;
}

export function createTroupe(scene: THREE.Scene, cast: Cast): Troupe {
  let actors: Actor[] = [];
  let leaving: Beast[] = [];
  let phase = 0;

  const post = (actor: Actor) => {
    const { x, z } = squareCenter(actor.square);
    actor.beast.put(x, z, frontOf(actor), true);
  };
  const recruit = (piece: PlacedPiece): Actor => {
    phase += 0.618;
    const actor = { ...piece, beast: cast.make(BREEDS[piece.side][piece.kind], phase % 1) };
    post(actor);
    scene.add(actor.beast.animal.group);
    actors.push(actor);
    return actor;
  };
  const dismiss = (actor: Actor) => {
    actors = actors.filter((other) => other !== actor);
    leaving.push(actor.beast);
  };
  const settle = () => {
    for (const { animal } of leaving) animal.dispose();
    leaving = [];
    for (const { beast } of actors) {
      beast.release();
      beast.animal.wear.overgrown = 0;
    }
  };

  const match = (pieces: readonly PlacedPiece[]) => {
    const spare = new Set(actors);
    const wanted: PlacedPiece[] = [];
    for (const piece of pieces) {
      const here = actors.find(
        (actor) =>
          actor.square === piece.square &&
          actor.side === piece.side &&
          actor.kind === piece.kind &&
          spare.has(actor),
      );
      if (here) spare.delete(here);
      else wanted.push(piece);
    }
    const back: PlacedPiece[] = [];
    for (const piece of wanted) {
      const goal = squareCenter(piece.square);
      const far = ({ square }: Actor) => {
        const { x, z } = squareCenter(square);
        return Math.hypot(x - goal.x, z - goal.z);
      };
      const [nearest] = [...spare]
        .filter((actor) => actor.side === piece.side && actor.kind === piece.kind)
        .sort((a, b) => far(a) - far(b));
      if (nearest) {
        spare.delete(nearest);
        nearest.square = piece.square;
      } else back.push(piece);
    }
    return { gone: [...spare], back };
  };

  return {
    actors: () => actors,
    bodies: () => {
      leaving = leaving.filter(({ animal }) => animal.group.parent !== null);
      return [...actors.map(({ beast }) => beast), ...leaving];
    },
    at: (square) => actors.find((actor) => actor.square === square),
    kingOf: (side) => actors.find((actor) => actor.side === side && actor.kind === "king"),
    recruit,
    dismiss,
    match,
    settle,
    arrange: (pieces) => {
      const { gone, back } = match(pieces);
      for (const actor of gone) dismiss(actor);
      settle();
      for (const actor of actors) {
        post(actor);
        for (const stain of actor.beast.animal.wear.stains) stain.w = 0;
      }
      for (const piece of back) recruit(piece);
    },
  };
}
