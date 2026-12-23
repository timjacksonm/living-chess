import * as THREE from "three/webgpu";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Beast } from "../animals/beast.ts";
import { DT, SPECIES } from "../animals/testing.ts";
import { squareCenter } from "../board/squares.ts";
import { createGame, restoreGame } from "../chess/game.ts";
import { type Opponent, SearchCancelled } from "../chess/opponent.ts";
import type { Habits } from "../keepsake.ts";
import type { HudState } from "../ui/state.ts";
import type { Farewell } from "./farewell.ts";
import { type Save, createMatch } from "./match.ts";
import { type Gesture, habitsOf, moveOf, tauntOf } from "./gestures.ts";
import { board, casting, chosen, glowing, skies, thickets } from "./testing.ts";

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
  own: number | null;
  opponent: Opponent;
}

function theatre(
  start: string,
  { pace = "calm", own = null, opponent = silent }: Partial<Setup> = {},
) {
  const { cast, made } = casting();
  const mourned: Farewell[] = [];
  const told: Pick<HudState, "parading" | "taunting" | "thinking">[] = [];
  let save: Save = { team: "pride", level: 1, own, game: { start, moves: [] } };
  const kept: (Save | null)[] = [];
  const habits: Habits = { team: "pride", level: 1, own: null, pace, muted: false };
  const match = createMatch(
    new THREE.Scene(),
    board,
    cast,
    habits,
    {
      changed: () => {
        const { parading, taunting, thinking } = match.state();
        told.push({ parading, taunting, thinking });
      },
      keep: (next) => {
        kept.push(next);
        save = next ?? save;
      },
      mourn: (farewell) => {
        mourned.push(farewell);
      },
    },
    opponent,
  );
  const run = (seconds: number, dt = DT) => {
    for (let past = 0; past < seconds; past += dt) match.update(dt, camera, 1000);
  };
  match.resume(save);
  run(0.5);
  return {
    match,
    run,
    made,
    mourned,
    told,
    kept,
    play: (from: string, to: string, luck?: number) => {
      const chance = vi.spyOn(Math, "random");
      if (luck !== undefined) chance.mockReturnValue(luck);
      match.press(NOWHERE, squareOf(from));
      match.press(NOWHERE, squareOf(to));
      run(DT);
      chance.mockRestore();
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
    expect(Math.min(...beasts.map((beast) => distance(beast, square)))).toBeLessThan(0.4);
  for (const { act, animal } of beasts) {
    expect(act.sink).toBeLessThan(0.001);
    expect(act.low).toBeLessThan(0.001);
    expect(animal.wear.overgrown).toBeLessThan(0.001);
  }
}

const QUEEN_TAKES = "4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1";
const KNIGHT_TAKES = "4k3/8/8/3p4/8/2N5/8/4K3 w - - 0 1";
const STORIES = [
  ["a plain kill", 0.9],
  ["a chase", 0.4],
  ["a prey that strikes first", 0.1],
] as const;
const PROMOTES = "8/P7/8/8/8/8/8/4K2k w - - 0 1";
const MATES = [
  ["the lioness", "6k1/5ppp/8/8/8/8/3Q1PPP/6K1 w - - 0 1", "d2", "d8", "g8"],
  ["a meerkat", "7k/7p/5NP1/8/8/8/8/6RK w - - 0 1", "g6", "g7", "h8"],
  ["the okapi", "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", "g5", "f7", "h8"],
] as const;

const eager = (from: string, to: string): Opponent => ({
  ...silent,
  choose: (source) => {
    const game = typeof source === "string" ? createGame(source) : restoreGame(source);
    const move = game.legalFrom(squareOf(from)).find((legal) => legal.to === squareOf(to));
    return move ? Promise.resolve(move) : Promise.reject(new Error("not a legal move"));
  },
});

const OPENING = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("a taunt", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("has every animal of yours taunt once, neighbours never in step, and switches itself off", () => {
    const stage = theatre(OPENING);
    const mine = stage.onStage().filter(({ animal }) => animal.group.position.z > 0);
    const shows = new Set(mine.flatMap(({ species }) => tauntOf(species.style, 0)));
    const shown = new Map<Beast, Set<Gesture>>();
    const now = new Map<Gesture, Beast[]>();
    for (const move of shows) {
      const { show } = move;
      vi.spyOn(move, "show").mockImplementation((share, into, beast, way) => {
        shown.set(beast, (shown.get(beast) ?? new Set()).add(move));
        now.set(move, [...(now.get(move) ?? []), beast]);
        show(share, into, beast, way);
      });
    }
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    const openings: (Gesture | undefined)[] = [];
    for (let round = 0; round < 2; round++) {
      shown.clear();
      stage.match.taunt();
      stage.run(DT / 2);
      expect(stage.told.at(-1)).toMatchObject({ taunting: true });
      let lasted = 0;
      for (; stage.match.state().taunting && lasted < 30; lasted += DT) {
        now.clear();
        stage.run(DT / 2);
        for (const together of now.values())
          for (const [i, one] of together.entries())
            for (const other of together.slice(i + 1)) {
              const [here, there] = [one, other].map(({ animal }) => animal.group.position);
              expect(here!.distanceTo(there!)).toBeGreaterThan(4);
            }
      }
      expect(lasted).toBeLessThan(12);
      expect(stage.told.at(-1)).toMatchObject({ taunting: false });
      for (const beast of mine) expect(shown.get(beast)?.size).toBe(1);
      const king = mine.find(({ species }) => species === SPECIES.lion)!;
      openings.push([...shown.get(king)!][0]);
    }
    expect(openings[0]).not.toBe(openings[1]);
  });

  it("stops at a second press, and when the game is left", () => {
    const stage = theatre(OPENING);
    for (const stop of [stage.match.taunt, stage.match.quit]) {
      stage.match.taunt();
      stage.run(2);
      expect(stage.match.state().taunting).toBe(true);
      stop();
      stage.run(DT);
      expect(stage.match.state().taunting).toBe(false);
    }
  });

  it("falls quiet when it is stopped, and sets off no rush of small moves after many presses", () => {
    const stage = theatre(OPENING);
    const king = stage.onStage().find(({ species }) => species === SPECIES.lion)!;
    stage.match.taunt();
    stage.run(0.3);
    stage.match.taunt();
    stage.run(0.6);
    expect(king.isBusy()).toBe(false);
    for (let presses = 0; presses < 9; presses++) {
      stage.match.taunt();
      stage.run(1.8);
      stage.match.taunt();
    }
    const begun = new Set<unknown>();
    const kinds = stage.pieces().filter(({ side }) => side === "white");
    for (const move of new Set(kinds.flatMap(({ kind }) => habitsOf(kind, "white"))))
      vi.spyOn(move, "show").mockImplementation((_, __, beast) => {
        if (beast.animal.group.position.z > 0) begun.add(beast);
      });
    stage.run(1);
    vi.restoreAllMocks();
    expect(begun.size).toBeLessThan(3);
  });

  it("never has two neighbours in a crowd roaring over each other", () => {
    const stage = theatre("4k3/8/8/8/8/8/RR6/RR5K w - - 0 1");
    const until = new Map<Beast, number>();
    let clock = 0;
    let worst = 0;
    for (const beast of stage.onStage()) {
      const { roar } = beast;
      vi.spyOn(beast, "roar").mockImplementation(() => {
        for (const [other, end] of until)
          if (other.animal.group.position.distanceTo(beast.animal.group.position) < 4.5)
            worst = Math.max(worst, end - clock);
        until.set(beast, clock + 4.6);
        roar();
      });
    }
    for (; clock < 60; clock += 1 / 20) {
      if (!stage.match.state().taunting) stage.match.taunt();
      stage.run(1 / 40, 1 / 20);
    }
    expect(until.size).toBeGreaterThan(3);
    expect(worst).toBeLessThan(0.1);
  });

  it("is over before a mated king falls, and can't start again", () => {
    const stage = theatre("6k1/5ppp/8/8/8/8/3Q1PPP/6K1 w - - 0 1");
    stage.match.taunt();
    stage.run(1);
    stage.play("d2", "d8");
    let past = 0;
    for (; stage.mourned.length === 0 && past < 30; past += DT) stage.run(DT / 2);
    expect(past).toBeLessThan(30);
    stage.run(DT);
    expect(stage.match.state().taunting).toBe(false);
    stage.match.taunt();
    stage.run(DT);
    expect(stage.match.state().taunting).toBe(false);
  });

  it("lets a taunting animal go to its kill, and leaves the rest at it", () => {
    const stage = theatre(QUEEN_TAKES);
    stage.match.taunt();
    stage.run(1.5);
    stage.play("d1", "d5");
    expect(stage.match.state().taunting).toBe(true);
    stage.run(70);
    expect(stage.match.state().taunting).toBe(false);
    expectOrder(stage);
  });

  it("makes no move for the other side and waits for the flight to end", () => {
    const stage = theatre(OPENING);
    const roars = stage.onStage().map((beast) => vi.spyOn(beast, "roar"));
    const before = stage.match.state().moves.length;
    stage.match.taunt();
    stage.run(3);
    const loud = stage.onStage().filter((_, i) => roars[i]!.mock.calls.length > 0);
    expect(loud.length).toBeGreaterThan(1);
    for (const beast of loud) expect(beast.animal.group.position.z).toBeGreaterThan(0);
    expect(stage.match.state().moves).toHaveLength(before);
    stage.match.start({ team: "pride", level: 1, own: null }, true);
    stage.match.taunt();
    stage.run(DT);
    expect(stage.match.state().taunting).toBe(false);
  });
});

describe("the parade before a match", () => {
  it("holds the rival's first move until it is over", async () => {
    const { match, run, told } = theatre(QUEEN_TAKES, { opponent: eager("e2", "e4") });
    told.length = 0;
    match.start({ team: "outcast", level: 1, own: null }, true);
    expect(told.length).toBeGreaterThan(0);
    for (const news of told) expect(news).toMatchObject({ parading: true, thinking: false });
    await Promise.resolve();
    run(5);
    expect(match.state()).toMatchObject({ parading: true, moves: [], canHint: false });
    match.begin();
    expect(told.at(-1)).toMatchObject({ parading: false, thinking: true });
    await Promise.resolve();
    run(3);
    expect(match.state()).toMatchObject({ parading: false, moves: ["e4"] });
  });

  it("takes no move from the player until it is over", () => {
    const { match, play } = theatre(QUEEN_TAKES);
    match.start({ team: "pride", level: 1, own: null }, true);
    play("e2", "e4");
    expect(match.state().moves).toEqual([]);
    match.begin();
    play("e2", "e4");
    expect(match.state().moves).toEqual(["e4"]);
  });

  it("ends with the match it belongs to", () => {
    const { match } = theatre(QUEEN_TAKES);
    match.start({ team: "pride", level: 1, own: null }, true);
    match.quit();
    expect(match.state()).toMatchObject({ parading: false, phase: "title" });
  });

  it("has each king roar once, when the camera comes to him", () => {
    const { match, run, onStage } = theatre(QUEEN_TAKES);
    match.start({ team: "pride", level: 1, own: null }, true);
    const kings = match.actors().filter(({ kind }) => kind === "king");
    const roars = kings.map(({ beast }) => vi.spyOn(beast, "roar"));
    expect(onStage()).toHaveLength(32);
    const counts = () => roars.map((roar) => roar.mock.calls.length);
    const visit = (king: number) => {
      const body = kings[king]?.beast.animal.group.position ?? spot;
      camera.position.set(body.x, 1.6, body.z - Math.sign(body.z) * 5);
      camera.lookAt(body.x, 1.2, body.z);
      camera.updateMatrixWorld();
      run(1);
    };
    camera.position.set(0, 30, 0);
    camera.updateMatrixWorld();
    run(1);
    expect(counts()).toEqual([0, 0]);
    visit(0);
    expect(counts()).toEqual([1, 0]);
    visit(1);
    visit(0);
    expect(counts()).toEqual([1, 1]);
  });
});

describe("a match between two computers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const rivals = () => {
    const asked: number[] = [];
    const opponent: Opponent = {
      ...silent,
      choose: (source, level) => {
        asked.push(level);
        return Promise.resolve(answer(source));
      },
    };
    return { asked, opponent };
  };

  it("has each side play at its own level, with a pause before every move", async () => {
    const { asked, opponent } = rivals();
    const stage = theatre(OPENING, { own: 5, opponent });
    const played: number[] = [];
    let still = 0;
    const pauses: number[] = [];
    for (let past = 0; past < 30; past += 0.1) {
      await Promise.resolve();
      stage.run(0.1);
      const { moves, busy } = stage.match.state();
      if (moves.length > played.length) {
        played.push(moves.length);
        pauses.push(still);
      }
      still = busy ? 0 : still + 0.1;
    }
    expect(played.length).toBeGreaterThan(4);
    expect(asked.slice(0, 4)).toEqual([5, 1, 5, 1]);
    for (const pause of pauses.slice(1)) expect(pause).toBeGreaterThan(0.6);
    expect(stage.kept.at(-1)).toMatchObject({ team: "pride", level: 1, own: 5 });
  });

  it("takes no move, hint or take-back from the one who watches", async () => {
    const { opponent } = rivals();
    const hint = vi.fn(() => Promise.reject(new SearchCancelled()));
    const stage = theatre(OPENING, { own: 5, opponent: { ...silent, hint } });
    stage.play("e2", "e4");
    stage.match.hint();
    stage.match.undo();
    expect(hint).not.toHaveBeenCalled();
    expect(stage.match.state()).toMatchObject({ moves: [], canUndo: false, canHint: false });
    expect(stage.match.point(NOWHERE, squareOf("e2"))).toBe(false);
    expect(chosen.size).toBe(0);

    const watching = theatre(OPENING, { own: 5, pace: "instant", opponent });
    await Promise.resolve();
    watching.run(1.2);
    const { moves } = watching.match.state();
    expect(moves).toHaveLength(1);
    watching.match.undo();
    expect(watching.match.state().moves).toEqual(moves);
  });

  it("has both sides taunt", () => {
    const stage = theatre(OPENING, { own: 5 });
    const shown = new Set<Beast>();
    for (const move of new Set(stage.onStage().flatMap((one) => tauntOf(one.species.style, 0)))) {
      const { show } = move;
      vi.spyOn(move, "show").mockImplementation((share, into, beast, way) => {
        shown.add(beast);
        show(share, into, beast, way);
      });
    }
    stage.match.taunt();
    stage.run(0.5);
    expect(stage.match.state().taunting).toBe(true);
    for (let past = 0; stage.match.state().taunting && past < 30; past += 0.5) stage.run(0.5);
    expect(stage.match.state().taunting).toBe(false);
    expect(shown.size).toBe(32);
  });

  it("plays to the end by itself and leaves nothing to resume", async () => {
    const { opponent } = rivals();
    const stage = theatre(OPENING, { own: 5, pace: "instant", opponent });
    for (let i = 0; i < 900 && stage.match.state().phase === "playing"; i++) {
      await Promise.resolve();
      stage.run(1, 0.1);
    }
    expect(stage.match.state().phase).toBe("over");
    expect(stage.kept.at(-1)).toBeNull();
  });
});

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

  it.each(["q", "r", "b", "n", "p"])(
    "survives a stuttering screen when a pawn takes %s",
    (prey) => {
      for (const dt of [0.1, 0.07, 0.04]) {
        const stage = theatre(`4k3/8/8/3${prey}4/4P3/8/8/4K3 w - - 0 1`, { pace: "swift" });
        stage.play("e4", "d5");
        stage.run(12, dt);
        expectOrder(stage);
      }
    },
  );

  it.each([0.4, 1.5, 3, 3.6, 4.4, 6, 8, 11])("takes back a capture after %f s", (seconds) => {
    const stage = theatre(QUEEN_TAKES);
    stage.play("d1", "d5");
    stage.run(seconds);
    stage.match.undo();
    stage.run(9);
    expect(stage.pieces()).toHaveLength(4);
    expectOrder(stage);
  });

  it.each([0.4, 0.8, 1.2, 2, 5])("turns the lioness back after %f s of a sprint", (seconds) => {
    const stage = theatre("4k3/8/8/3Q3p/8/8/8/4K3 w - - 0 1");
    const queen = stage.onStage().find((beast) => distance(beast, squareOf("d5")) < 0.1)!;
    const front = queen.bearing();
    stage.play("d5", "h5");
    stage.run(seconds);
    const chance = vi.spyOn(Math, "random").mockReturnValue(0.99);
    stage.match.undo();
    stage.run(8);
    chance.mockRestore();
    expect(distance(queen, squareOf("d5"))).toBeLessThan(0.4);
    expect(Math.cos(queen.animal.group.rotation.y - front)).toBeGreaterThan(0.98);
  });

  it("frees the paws of an animal that is caught in the middle of a habit", () => {
    const stage = theatre("4k3/8/4p3/3b4/8/8/8/3QK3 w - - 0 1");
    const prey = stage.onStage().find((beast) => distance(beast, squareOf("d5")) < 0.1)!;
    const busy = () => Object.values(prey.act.paws).some(({ weight }) => weight > 0.3);
    const chance = vi.spyOn(Math, "random").mockReturnValue(0.01);
    for (let i = 0; i < 400 && !busy(); i++) stage.run(0.1);
    chance.mockRestore();
    expect(busy()).toBe(true);
    stage.play("d1", "d5");
    stage.run(0.4);
    expect(busy()).toBe(false);
  });

  it.each(STORIES)("tells %s and brings the winner home", (story, luck) => {
    const stage = theatre(QUEEN_TAKES);
    const [queen, pawn] = ["d1", "d5"].map(
      (at) => stage.match.actors().find(({ square }) => square === squareOf(at))!.beast,
    ) as [Beast, Beast];
    stage.play("d1", "d5", luck);
    let ran = 0;
    for (let past = 0; past < 9; past += 0.1) {
      stage.run(0.1);
      ran = Math.max(ran, distance(pawn, squareOf("d5")));
    }
    stage.run(15);
    expect(ran > 1.5).toBe(story === "a chase");
    expect(queen.animal.wear.stains[1].w > 0).toBe(story === "a prey that strikes first");
    expect(stage.pieces()).toHaveLength(3);
    expectOrder(stage);
  });

  it.each(STORIES)("takes back %s at any moment", (_, luck) => {
    for (const seconds of [1, 1.8, 2.6, 3.5, 5]) {
      const stage = theatre(QUEEN_TAKES);
      stage.play("d1", "d5", luck);
      stage.run(seconds);
      stage.match.undo();
      stage.run(9);
      expect(stage.pieces()).toHaveLength(4);
      expectOrder(stage);
    }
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
    expect(chosen).toContain(squareOf("d1"));
    stage.match.press(NOWHERE, squareOf("d1"));
    stage.match.press(NOWHERE, squareOf("d2"));
    expect(stage.match.state().moves).toEqual(["Qd2"]);
  });

  it("names the animal under the pointer, but not while they move", () => {
    const stage = theatre(QUEEN_TAKES);
    const { match } = stage;
    const pointed = () => match.state().pointed;
    expect(pointed()).toBeNull();
    match.point(NOWHERE, squareOf("d5"));
    expect(pointed()).toMatchObject({ team: "outcast" });
    match.point(NOWHERE, squareOf("d1"));
    expect(pointed()).toEqual({ kind: "queen", team: "pride" });
    match.press(NOWHERE, squareOf("d1"));
    match.press(NOWHERE, squareOf("d5"));
    stage.run(0.2);
    expect(pointed()).toBeNull();
  });

  it("lights up what a click would act on, and nothing else", () => {
    const stage = theatre(QUEEN_TAKES);
    const { match } = stage;
    const lit = (name: string) =>
      match.actors().find(({ square }) => square === squareOf(name))!.beast.animal.wear.lit;
    expect(match.point(NOWHERE, squareOf("d5"))).toBe(false);
    expect(match.point(NOWHERE, squareOf("d1"))).toBe(true);
    stage.run(0.5);
    expect(lit("d1")).toBeGreaterThan(0.9);
    expect(lit("d5")).toBe(0);
    match.press(NOWHERE, squareOf("d1"));
    expect(match.point(NOWHERE, squareOf("d5"))).toBe(true);
    stage.run(0.5);
    expect(lit("d5")).toBeGreaterThan(0.9);
    expect(lit("d1")).toBeGreaterThan(0.4);
    expect([...chosen].sort()).toEqual([squareOf("d1"), squareOf("d5")].sort());
    match.press(NOWHERE, squareOf("d5"));
    expect(match.point(NOWHERE, squareOf("d1"))).toBe(false);
    expect(chosen.size).toBe(0);
    stage.run(1);
    for (const { animal } of stage.onStage()) expect(animal.wear.lit).toBeLessThan(0.01);
  });

  it("puts every light out when a move is taken back or the game is left", () => {
    const { match } = theatre(QUEEN_TAKES);
    match.press(NOWHERE, squareOf("d1"));
    match.point(NOWHERE, squareOf("d1"));
    expect([...chosen]).toEqual([squareOf("d1")]);
    match.point(null, null);
    match.press(NOWHERE, null);
    expect(chosen.size).toBe(0);
    match.press(NOWHERE, squareOf("d1"));
    match.quit();
    expect(chosen.size).toBe(0);
  });

  it("knows an animal by its head, from the player's seat", () => {
    const { match } = theatre("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    const seat = new THREE.Vector3(0, 23, 15);
    for (const { beast } of match.actors()) beast.animal.group.updateMatrixWorld(true);
    const mine = match.actors().filter(({ side }) => side === "white");
    const missed = mine.filter(({ kind, beast }) => {
      const head = new THREE.Vector3().setFromMatrixPosition(
        beast.animal.bones.get("head")!.matrixWorld,
      );
      match.point(new THREE.Ray(seat, head.sub(seat).normalize()), null);
      return match.state().pointed?.kind !== kind;
    });
    expect(missed).toEqual([]);
  });

  it("forgets what was pointed at when a new game opens", () => {
    const { match } = theatre(QUEEN_TAKES);
    match.point(NOWHERE, squareOf("d5"));
    match.quit();
    match.start({ team: "pride", level: 1, own: null });
    expect(match.state().pointed).toBeNull();
  });

  it.each(["calm", "swift"] as const)("greets on the title in its own time, at %s", (pace) => {
    const { match, run } = theatre(QUEEN_TAKES, { pace });
    match.quit();
    const king = match.actors().find(({ kind, side }) => kind === "king" && side === "black")!;
    const roar = vi.spyOn(king.beast, "roar");
    match.greet("outcast");
    run(1.3);
    expect(roar).not.toHaveBeenCalled();
    run(0.4);
    expect(roar).toHaveBeenCalledOnce();
  });

  it("drops the greeting when the game begins", () => {
    const { match, run } = theatre(QUEEN_TAKES);
    match.quit();
    const roars = match.actors().map(({ beast }) => vi.spyOn(beast, "roar"));
    match.greet("pride");
    match.start({ team: "pride", level: 1, own: null });
    run(2);
    for (const roar of roars) expect(roar).not.toHaveBeenCalled();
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

  it("lets the rival answer even when a scene breaks down", async () => {
    const stage = theatre(QUEEN_TAKES, {
      opponent: { ...silent, choose: (source) => Promise.resolve(answer(source)) },
    });
    const complaint = vi.spyOn(console, "error").mockReturnValue();
    const hunter = stage.onStage().find((beast) => distance(beast, squareOf("d1")) < 0.1);
    if (!hunter) throw new Error("nobody stands on d1");
    vi.spyOn(hunter, "walkTo").mockImplementationOnce(() => {
      throw new Error("the lioness forgot her part");
    });
    stage.play("d1", "d5");
    expect(complaint).toHaveBeenCalledOnce();
    expectOrder(stage);
    await Promise.resolve();
    stage.run(20);
    expect(stage.match.state()).toMatchObject({ turn: "you", busy: false });
    expect(stage.match.state().moves).toHaveLength(2);
    complaint.mockRestore();
  });

  it("ends a game at the instant pace even when the winner's voice fails", () => {
    const stage = theatre("6k1/5ppp/8/8/8/8/3Q1PPP/6K1 w - - 0 1", { pace: "instant" });
    const complaint = vi.spyOn(console, "error").mockReturnValue();
    stage.match.press(NOWHERE, squareOf("d2"));
    for (const beast of stage.made)
      vi.spyOn(beast, "say").mockImplementation(() => {
        throw new Error("hoarse");
      });
    stage.match.press(NOWHERE, squareOf("d8"));
    expect(complaint).toHaveBeenCalledOnce();
    expect(stage.match.state()).toMatchObject({ phase: "over", result: { winner: "you" } });
    complaint.mockRestore();
  });

  it("keeps a new game before its first move, so a reload never brings back an older one", () => {
    const { match, kept } = theatre(QUEEN_TAKES);
    match.start({ team: "outcast", level: 3, own: null });
    expect(kept.at(-1)).toMatchObject({ team: "outcast", level: 3, game: { moves: [] } });
  });

  it("shows an instant answer for a moment only, so it never looks like a choice", async () => {
    const stage = theatre(QUEEN_TAKES, {
      pace: "instant",
      opponent: { ...silent, choose: (source) => Promise.resolve(answer(source)) },
    });
    stage.play("d1", "d2");
    await Promise.resolve();
    stage.run(1);
    expect(stage.match.state().turn).toBe("you");
    expect(glowing.size).toBe(2);
    stage.run(2);
    expect(glowing.size).toBe(0);
  });

  it("raises undergrowth over a promotion and parts it again", () => {
    const stage = theatre(PROMOTES);
    thickets.length = 0;
    stage.play("a7", "a8");
    stage.match.promote("queen");
    stage.run(12);
    expect(thickets).toEqual([{ square: squareOf("a8"), withered: false, parted: true }]);
    expect(stage.match.actors().find(({ kind }) => kind === "queen")?.beast.act.sink).toBe(0);
    expectOrder(stage);
  });
});

describe("a checkmate", () => {
  it("shows the killer where nobody stands in the way", () => {
    const [[, fen, from, to]] = MATES;
    const stage = theatre(fen);
    for (const { beast } of stage.match.actors()) beast.animal.group.updateMatrixWorld(true);
    stage.play(from, to);
    while (stage.mourned.length === 0) stage.run(0.5);
    const { veiled, king } = stage.mourned[0]!;
    expect(veiled(new THREE.Vector3(king.x, 30, king.z))).toBeLessThan(0.2);
    expect(veiled(new THREE.Vector3(king.x, 0.4, 20))).toBeGreaterThan(0.1);
  });

  const LUCKS = [0.1, 0.9];
  const ENDS = MATES.flatMap((mate) => LUCKS.map((luck) => [...mate, luck] as const));
  it.each(ENDS)("by %s kills the king and leaves him lying", (_, fen, from, to, at, luck) => {
    const stage = theatre(fen);
    const king = stage.match.actors().find((actor) => actor.square === squareOf(at))!;
    const chance = vi.spyOn(Math, "random").mockReturnValue(luck);
    stage.play(from, to);
    let furthest = 0;
    for (let past = 0; past < 4; past += 0.1) {
      stage.run(0.1);
      if (king.beast.isDown()) continue;
      for (const { at: paw } of king.beast.feet)
        furthest = Math.max(furthest, Math.abs(paw.x), Math.abs(paw.z));
    }
    chance.mockRestore();
    expect(furthest).toBeLessThan(8.5);
    expect(stage.match.state().phase).toBe("playing");
    for (let past = 0; past < 40 && stage.match.state().phase === "playing"; past++) stage.run(1);
    expect(stage.match.state()).toMatchObject({ phase: "over", result: { winner: "you" } });
    expect(stage.mourned.map(({ fallen }) => fallen)).toEqual([false, true]);
    expect(stage.mourned[0]!.king).toEqual(squareCenter(squareOf(at)));
    expect(king.beast.isDown()).toBe(true);
    stage.run(20);
    expect(king.beast.animal.group.parent).not.toBeNull();
    expect(king.beast.animal.wear.overgrown).toBeGreaterThan(0.4);
    const killer = stage.match.actors().find((actor) => actor.square === squareOf(to))!;
    killer.beast.spot(spot);
    const away = squareCenter(squareOf(at));
    expect(Math.hypot(spot.x - away.x, spot.z - away.z)).toBeGreaterThan(1.2);
    for (const other of stage.match.actors())
      if (other !== killer) expect(distance(killer.beast, other.square)).toBeGreaterThan(1.6);
  });

  it.each([2, 6, 9, 13, 30])("can be taken back after %f s", (seconds) => {
    const [[, fen, from, to]] = MATES;
    const stage = theatre(fen);
    stage.play(from, to);
    stage.run(seconds);
    stage.match.undo();
    stage.run(9);
    expect(stage.match.state().phase).toBe("playing");
    expectOrder(stage);
  });

  it("clears the body away for the next game", () => {
    const [[, fen, from, to]] = MATES;
    const stage = theatre(fen);
    stage.play(from, to);
    stage.run(30);
    stage.match.start({ team: "pride", level: 1, own: null });
    stage.run(1);
    expect(stage.onStage()).toHaveLength(32);
    expect(stage.onStage().some((beast) => beast.isDown())).toBe(false);
  });
});

describe("moods", () => {
  const FORK = "4k3/8/8/2p5/3N4/8/8/4K2r w - - 0 1";
  const lowest = (stage: ReturnType<typeof theatre>, name: string, seconds = 4) => {
    const { beast } = stage.match.actors().find((actor) => actor.square === squareOf(name))!;
    let least = Infinity;
    for (let past = 0; past < seconds; past += 0.2) {
      stage.run(0.2);
      least = Math.min(least, beast.mood.low);
    }
    return least;
  };

  it("makes a hanging piece and a king in check cower, and lets the others be", () => {
    const stage = theatre(FORK);
    stage.run(3);
    expect(lowest(stage, "d4")).toBeGreaterThan(0.6);
    expect(lowest(stage, "e1")).toBeGreaterThan(0.6);
    expect(lowest(stage, "e8")).toBeLessThan(0.1);
  });

  it("lifts as soon as the threat is answered", () => {
    const stage = theatre("4k3/8/8/2p5/3N4/8/8/4K3 w - - 0 1");
    stage.run(3);
    stage.play("d4", "f5");
    stage.run(9);
    expect(lowest(stage, "f5", 12)).toBeLessThan(0.1);
  });

  it.each(STORIES)("leave the winner alone during %s", (_, luck) => {
    const stage = theatre("4k3/8/8/8/3p4/3Q4/8/4K3 w - - 0 1");
    const { beast } = stage.match.actors().find(({ kind }) => kind === "queen")!;
    stage.play("d3", "d4", luck);
    stage.run(1);
    for (let past = 1; past < 5; past += 0.1) {
      stage.run(0.1);
      expect(Math.abs(beast.mood.low)).toBeLessThan(0.05);
    }
    stage.run(8);
    expect(distance(beast, squareOf("d4"))).toBeLessThan(0.2);
  });

  it("dries the animals after a shower, never two shaking at once", () => {
    const stage = theatre("4k3/pppp4/8/8/8/8/4PPPP/3QKB2 w - - 0 1");
    const shaken = new Set<Beast>();
    let most = 0;
    skies.rain = 0.9;
    stage.run(20);
    expect(stage.onStage().some((beast) => beast.mood.shiver !== 0)).toBe(false);
    skies.rain = 0.1;
    for (let past = 0; past < 40; past += DT) {
      stage.run(DT / 2);
      const shaking = stage.onStage().filter((beast) => beast.mood.shiver > 0.02);
      for (const beast of shaking) shaken.add(beast);
      most = Math.max(most, shaking.length);
    }
    skies.rain = 0;
    expect(most).toBe(1);
    expect(shaken.size).toBeLessThan(stage.onStage().length / 2);
  });

  it("never lets two animals make the same move at once", () => {
    const pieces = ["king", "queen", "rook", "bishop", "knight", "pawn"] as const;
    const moves = new Set(
      pieces.flatMap((piece) => [...habitsOf(piece, "white"), ...habitsOf(piece, "black")]),
    );
    const showing = new Map<unknown, Set<Beast>>();
    for (const move of moves) {
      const { show } = move;
      vi.spyOn(move, "show").mockImplementation((share, into, beast, way) => {
        const together = showing.get(moveOf(move)) ?? new Set();
        showing.set(moveOf(move), together.add(beast));
        show(share, into, beast, way);
      });
    }
    const stage = theatre("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    let shown = 0;
    for (let past = 0; past < 60; past += DT) {
      showing.clear();
      stage.run(DT / 2);
      for (const together of showing.values()) expect(together.size).toBe(1);
      shown = Math.max(shown, showing.size);
    }
    expect(shown).toBeGreaterThan(4);
    vi.restoreAllMocks();
  }, 30_000);

  it("looks up at thunder without leaving its square", () => {
    const stage = theatre("4k3/pp6/8/8/8/8/6PP/3QKB2 w - - 0 1");
    const perked = stage.onStage().map((beast) => vi.spyOn(beast, "perk"));
    skies.thunder = 0.8;
    stage.run(DT / 2);
    skies.thunder = 0;
    stage.run(2);
    for (const perk of perked) expect(perk).toHaveBeenCalledOnce();
    for (const { beast, square } of stage.match.actors())
      expect(distance(beast, square)).toBeLessThan(0.1);
  });

  it("keeps the hunters near their squares", () => {
    const stage = theatre(FORK);
    const hunters = ["c5", "h1"].map(squareOf);
    let furthest = 0;
    let moved = 0;
    for (let past = 0; past < 90; past += 0.5) {
      stage.run(0.5);
      for (const { beast, square } of stage.match.actors()) {
        const far = distance(beast, square);
        furthest = Math.max(furthest, far);
        if (hunters.includes(square)) moved = Math.max(moved, far);
      }
    }
    expect(moved).toBeGreaterThan(0.2);
    expect(furthest).toBeLessThan(0.4);
  });
});

function answer(source: Parameters<Opponent["choose"]>[0]) {
  if (typeof source === "string") throw new Error("the match sends whole games");
  const [first] = restoreGame(source).legalMoves();
  if (!first) throw new Error("no move left");
  return first;
}
