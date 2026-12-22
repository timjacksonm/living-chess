import * as THREE from "three/webgpu";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DT } from "../animals/testing.ts";
import { squareCenter } from "../board/squares.ts";
import { type Game, createGame } from "../chess/game.ts";
import { seededRandom } from "../chess/random.ts";
import type { Move } from "../chess/rules.ts";
import type { Script } from "../fights/scene.ts";
import { createBlood } from "../render/blood.ts";
import { perform, vigilOf } from "./moves.ts";
import { board, casting } from "./testing.ts";
import { createTroupe } from "./troupe.ts";

function theatre(game: Game) {
  const troupe = createTroupe(new THREE.Scene(), casting().cast);
  troupe.arrange(game.position.pieces());
  let asides: Script[] = [];
  const blood = createBlood(board);
  const aside = (script: Script) => {
    script.next();
    asides.push(script);
  };
  const act = (move: Move): number => {
    const script = perform(move, {
      troupe,
      board,
      blood,
      aside,
      startle: () => undefined,
      boast: () => undefined,
    });
    script.next();
    let seconds = 0;
    for (let done = false; !done && seconds < 60; seconds += DT) {
      done = script.next(DT).done ?? false;
      asides = asides.filter((other) => !other.next(DT).done);
      for (const beast of troupe.bodies()) beast.update(DT);
    }
    return seconds;
  };
  return { troupe, act };
}

const spot = new THREE.Vector3();
function lost(game: Game, { actors, at }: ReturnType<typeof theatre>["troupe"]): string[] {
  const pieces = game.position.pieces();
  const wrong = pieces
    .filter(({ square, side, kind }) => {
      const actor = at(square);
      if (actor?.side !== side || actor.kind !== kind) return true;
      const { x, z } = squareCenter(square);
      actor.beast.spot(spot);
      return Math.hypot(spot.x - x, spot.z - z) > 0.3;
    })
    .map(({ square, side, kind }) => `${side} ${kind} on ${String(square)}`);
  return actors().length === pieces.length ? wrong : [...wrong, "a spare animal"];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a performed game", () => {
  it.each([1, 2])(
    "keeps every animal on its piece's square, game %i",
    (seed) => {
      const game = createGame();
      const stage = theatre(game);
      const random = seededRandom(seed);
      vi.spyOn(Math, "random").mockImplementation(seededRandom(seed + 100));
      for (let ply = 0; ply < 60 && !game.isOver(); ply++) {
        const moves = game.legalMoves();
        const takes = moves.filter((move) => move.captured);
        const from = takes.length > 0 && random() < 0.5 ? takes : moves;
        const choice = from[Math.floor(random() * from.length)];
        if (!choice) break;
        const seconds = stage.act(game.play(choice));
        expect(seconds, `${choice.piece} move ${String(ply)}`).toBeLessThan(28);
        expect(lost(game, stage.troupe), `after ply ${String(ply)}`).toEqual([]);
      }
    },
    30_000,
  );

  it.each([
    ["castling short", "4k2r/8/8/8/8/8/8/R3K2R w KQk - 0 1", 60, 62],
    ["castling long", "4k2r/8/8/8/8/8/8/R3K2R w KQk - 0 1", 60, 58],
    ["en passant", "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", 28, 19],
    ["promotion", "8/P7/8/8/8/8/8/4K2k w - - 0 1", 8, 0],
  ])("carries out %s", (_, fen, from, to) => {
    const game = createGame(fen);
    const stage = theatre(game);
    const promotion = game.legalFrom(from).find((move) => move.to === to)?.promotion;
    stage.act(game.play({ from, to, ...(promotion ? { promotion } : {}) }));
    expect(lost(game, stage.troupe)).toEqual([]);
  });
});

describe("the winner's watch", () => {
  const square = (name: string) => (8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97;
  it.each([
    ["stays when it already stands beside him", "7k/6Q1/5K2/8/8/8/8/8 b - - 0 1", "g7", "h8", "g7"],
    ["comes near on the side it came from", "7k/8/8/8/8/8/8/K6R b - - 0 1", "h1", "h8", "h7"],
    ["keeps out of his sun", "4k3/8/8/8/8/8/8/Q6K b - - 0 1", "a1", "e8", "d7"],
    ["goes home when every square is taken", "6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1", "f7", "h8", "f7"],
  ])("%s", (_, fen, hunter, king, watch) => {
    const troupe = createTroupe(new THREE.Scene(), casting().cast);
    troupe.arrange(createGame(fen).position.pieces());
    const at = (name: string) => troupe.at(square(name))!;
    expect(vigilOf(at(hunter), at(king), { troupe, board })).toBe(square(watch));
  });
});
