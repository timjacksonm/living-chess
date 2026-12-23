import { expect, test } from "vitest";
import type { PieceKind } from "../chess/rules.ts";
import type { HudState, Team } from "./state.ts";
import { captionText, countTaken, resultText, statusText, takenText, turnsOf } from "./words.ts";

const playing: HudState = {
  phase: "playing",
  parading: false,
  taunting: false,
  team: "pride",
  level: 1,
  own: null,
  turn: "you",
  thinking: false,
  busy: false,
  check: null,
  result: null,
  moves: [],
  taken: { pride: [], outcast: [] },
  canUndo: false,
  canHint: true,
  promoting: false,
  pointed: null,
  pace: "calm",
  muted: false,
  saved: false,
};

test("the status says whose turn it is and stays quiet while animals move", () => {
  expect(statusText(playing)).toBe("Your move");
  expect(statusText({ ...playing, busy: true })).toBe("");
  expect(statusText({ ...playing, turn: "rival", thinking: true })).toBe(
    "The Outcasts are thinking",
  );
  expect(statusText({ ...playing, team: "outcast", turn: "rival", thinking: true })).toBe(
    "The Pride is thinking",
  );
});

test("check is announced to either side", () => {
  expect(statusText({ ...playing, check: "you" })).toBe("Check. Your move");
  expect(statusText({ ...playing, turn: "rival", busy: true, check: "rival" })).toBe("Check");
});

test("the caption says which piece an animal is", () => {
  const caption = (kind: PieceKind, team: Team = "pride") =>
    captionText({ ...playing, pointed: { kind, team } });
  expect(captionText(playing)).toBe("");
  expect(caption("bishop")).toBe("Mandrill, a bishop");
  expect(caption("king", "outcast")).toBe("Lion, the king");
  expect(caption("pawn")).toBe("Meerkat, a pawn");
  expect(caption("pawn", "outcast")).toBe("Mongoose, a pawn");
});

test("the result names the winning side, whoever played it", () => {
  const over: HudState = { ...playing, phase: "over", team: "outcast" };
  const title = (winner: "you" | "rival" | null) =>
    resultText({ ...over, result: { winner, how: "Checkmate" } }).title;
  expect(title("you")).toBe("The Outcasts win");
  expect(title("rival")).toBe("The Pride wins");
  expect(title(null)).toBe("A draw");
});

test("a watched game belongs to neither side", () => {
  const watched: HudState = { ...playing, own: 4 };
  expect(statusText({ ...watched, thinking: true })).toBe("The Pride is thinking");
  expect(statusText({ ...watched, turn: "rival", thinking: true })).toBe(
    "The Outcasts are thinking",
  );
  expect(statusText(watched)).toBe("");
  expect(
    resultText({ ...watched, phase: "over", result: { winner: "you", how: "Checkmate" } }),
  ).toEqual({ title: "The Pride wins", detail: "Checkmate. The jungle is theirs." });
});

test("losses are grouped by animal", () => {
  expect(countTaken(["queen", "pawn", "pawn"])).toEqual([
    { kind: "pawn", count: 2 },
    { kind: "queen", count: 1 },
  ]);
  expect(takenText(["knight", "knight", "pawn"], "outcast")).toBe(
    "The Outcasts lost 1 mongoose, 2 okapi",
  );
});

test("moves pair up into turns", () => {
  expect(turnsOf(["e4", "e5", "Nf3"])).toEqual([
    ["e4", "e5"],
    ["Nf3", ""],
  ]);
});
