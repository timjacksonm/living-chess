import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import type { Beast } from "../animals/beast.ts";
import { DT } from "../animals/testing.ts";
import { squareCenter } from "../board/squares.ts";
import { restoreGame } from "../chess/game.ts";
import { type Opponent, SearchCancelled } from "../chess/opponent.ts";
import type { Habits } from "../keepsake.ts";
import { type Save, createMatch } from "./match.ts";
import { board, casting } from "./testing.ts";

const NOWHERE = new THREE.Ray(new THREE.Vector3(0, 60, 0), new THREE.Vector3(0, 1, 0));
const camera = new THREE.PerspectiveCamera();
const silent: Opponent = {
  choose: () => new Promise(() => undefined),
  hint: () => Promise.reject(new SearchCancelled()),
  cancel: () => undefined,
  dispose: () => undefined,
};
const squareOf = (name: string) =>
  (8 - Number(name[1])) * 8 + name.charCodeAt(0) - "a".charCodeAt(0);

interface Setup {
  pace: Habits["pace"];
  opponent: Opponent;
}

function theatre(start: string, { pace = "calm", opponent = silent }: Partial<Setup> = {}) {
  const { cast, made } = casting();
  let save: Save = { team: "pride", level: 1, game: { start, moves: [] } };
  const habits: Habits = { team: "pride", level: 1, pace, muted: false };
  const match = createMatch(
    new THREE.Scene(),
    board,
    cast,
    habits,
    () => undefined,
    (next) => {
      save = next ?? save;
    },
    opponent,
  );
  const run = (seconds: number) => {
    for (let past = 0; past < seconds; past += DT) match.update(DT, camera, 1000);
  };
  match.resume(save);
  run(0.5);
  return {
    match,
    run,
    made,
    play: (from: string, to: string) => {
      match.press(NOWHERE, squareOf(from));
      match.press(NOWHERE, squareOf(to));
    },
    onStage: () => made.filter(({ animal }) => animal.group.parent !== null),
    pieces: () => restoreGame(save.game).position.pieces(),
  };
}

const spot = new THREE.Vector3();
const distance = (beast: Beast, square: number) => {
  const { x, z } = squareCenter(square);
  beast.spot(spot);
  return Math.hypot(spot.x - x, spot.z - z);
};

function expectOrder({ onStage, pieces }: ReturnType<typeof theatre>) {
  const beasts = onStage();
  const squares = pieces().map(({ square }) => square);
  expect(beasts).toHaveLength(squares.length);
  for (const square of squares)
    expect(Math.min(...beasts.map((beast) => distance(beast, square)))).toBeLessThan(0.1);
  for (const { act, animal } of beasts) {
    expect(act.sink).toBeLessThan(0.001);
    expect(act.low).toBeLessThan(0.001);
    expect(animal.wear.overgrown).toBeLessThan(0.001);
  }
}

const QUEEN_TAKES = "4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1";
const KNIGHT_TAKES = "4k3/8/8/3p4/8/2N5/8/4K3 w - - 0 1";
const PROMOTES = "8/P7/8/8/8/8/8/4K2k w - - 0 1";

describe("a match", () => {
  it("animates the prey until the jungle has taken it", () => {
    const stage = theatre(QUEEN_TAKES);
    const prey = stage.onStage().find((beast) => distance(beast, squareOf("d5")) < 0.1);
    stage.play("d1", "d5");
    let deepest = 0;
    let down = false;
    for (let i = 0; i < 160; i++) {
      stage.run(0.1);
      down ||= prey?.isDown() ?? false;
      deepest = Math.min(deepest, prey?.animal.group.position.y ?? 0);
    }
    expect(down).toBe(true);
    expect(deepest).toBeLessThan(-0.2);
    expect(prey?.animal.group.parent).toBeNull();
    expectOrder(stage);
  });

  it.each([0.4, 1.5, 3, 3.6, 4.4, 6, 8, 11])("takes back a capture after %f s", (seconds) => {
    const stage = theatre(QUEEN_TAKES);
    stage.play("d1", "d5");
    stage.run(seconds);
    stage.match.undo();
    stage.run(9);
    expect(stage.pieces()).toHaveLength(4);
    expectOrder(stage);
  });

  it.each([1, 1.5, 4, 7])("takes back a knight's capture after %f s", (seconds) => {
    const stage = theatre(KNIGHT_TAKES);
    stage.play("c3", "d5");
    stage.run(seconds);
    stage.match.undo();
    stage.run(9);
    expectOrder(stage);
  });

  it.each([1, 2.5, 3.5, 5])("takes back a promotion after %f s", (seconds) => {
    const stage = theatre(PROMOTES);
    stage.play("a7", "a8");
    stage.match.promote("queen");
    stage.run(seconds);
    stage.match.undo();
    stage.run(9);
    expectOrder(stage);
  });

  it("takes back two moves in quick succession", () => {
    const stage = theatre(QUEEN_TAKES, {
      opponent: { ...silent, choose: (source) => Promise.resolve(answer(source)) },
    });
    stage.play("d1", "d5");
    stage.run(4);
    stage.match.undo();
    stage.play("d1", "d4");
    stage.run(1);
    stage.match.undo();
    stage.run(9);
    expectOrder(stage);
  });

  it("leaves no fight behind when the player quits", () => {
    const stage = theatre(QUEEN_TAKES);
    stage.play("d1", "d5");
    stage.run(5);
    stage.match.quit();
    stage.run(1);
    expect(stage.onStage()).toHaveLength(32);
  });

  it("keeps its animals between instant moves", () => {
    const stage = theatre(QUEEN_TAKES, { pace: "instant" });
    const before = stage.made.length;
    stage.play("d1", "d5");
    stage.run(1);
    expect(stage.made).toHaveLength(before);
    expectOrder(stage);
  });

  it("lets a hinted piece stay chosen when pressed", async () => {
    const stage = theatre(QUEEN_TAKES, {
      opponent: { ...silent, hint: (source) => Promise.resolve(answer(source)) },
    });
    stage.match.hint();
    await Promise.resolve();
    stage.match.press(NOWHERE, squareOf("d1"));
    stage.match.press(NOWHERE, squareOf("d2"));
    expect(stage.match.state().moves).toEqual(["Qd2"]);
  });

  it("drops a promotion the player thinks better of", () => {
    const stage = theatre(PROMOTES);
    stage.play("a7", "a8");
    expect(stage.match.state().promoting).toBe(true);
    stage.match.promote(null);
    expect(stage.match.state()).toMatchObject({ promoting: false, moves: [] });
  });

  it("still answers when the opponent keeps failing", async () => {
    const stage = theatre(QUEEN_TAKES, {
      pace: "instant",
      opponent: { ...silent, choose: () => Promise.reject(new Error("no worker")) },
    });
    stage.play("d1", "d2");
    for (let i = 0; i < 8; i++) await Promise.resolve();
    stage.run(2);
    expect(stage.match.state()).toMatchObject({ thinking: false, turn: "you" });
  });
});

function answer(source: Parameters<Opponent["choose"]>[0]) {
  if (typeof source === "string") throw new Error("the match sends whole games");
  const [first] = restoreGame(source).legalMoves();
  if (!first) throw new Error("no move left");
  return first;
}
