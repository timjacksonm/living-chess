import { KINDS, type PieceKind } from "../chess/rules.ts";
import type { HudState, Pace, Player, Team } from "./state.ts";

export type Animal =
  "meerkat" | "mongoose" | "okapi" | "mandrill" | "elephant" | "lioness" | "lion";

export const TEAM_NAMES: Record<Team, string> = { pride: "The Pride", outcast: "The Outcasts" };

export const PACES: readonly Pace[] = ["calm", "swift", "instant"];

const ANIMALS: Record<Exclude<PieceKind, "pawn">, Animal> = {
  knight: "okapi",
  bishop: "mandrill",
  rook: "elephant",
  queen: "lioness",
  king: "lion",
};

export function animalOf(kind: PieceKind, team: Team): Animal {
  if (kind === "pawn") return team === "pride" ? "meerkat" : "mongoose";
  return ANIMALS[kind];
}

export function nextPace(pace: Pace): Pace {
  return PACES[(PACES.indexOf(pace) + 1) % PACES.length] ?? "calm";
}

export const otherTeam = (team: Team): Team => (team === "pride" ? "outcast" : "pride");

function teamOf(player: Player, team: Team): Team {
  return player === "you" ? team : otherTeam(team);
}

function turnText(state: HudState): string {
  if (state.thinking)
    return teamOf(state.turn, state.team) === "pride"
      ? "The Pride is thinking"
      : "The Outcasts are thinking";
  if (state.busy || state.own !== null || state.turn === "rival") return "";
  return "Your move";
}

export function statusText(state: HudState): string {
  if (state.phase !== "playing") return "";
  if (state.parading) return "Click, tap or press a key to skip";
  const turn = turnText(state);
  if (!state.check) return turn;
  return turn ? `Check. ${turn}` : "Check";
}

export function resultText(state: HudState): { title: string; detail: string } {
  if (!state.result) return { title: "", detail: "" };
  const { winner, how } = state.result;
  if (!winner) return { title: "A draw", detail: `${how}. The jungle is shared.` };
  const team = teamOf(winner, state.team);
  const verb = team === "pride" ? "wins" : "win";
  const owner = winner === "you" && state.own === null ? "yours" : "theirs";
  return { title: `${TEAM_NAMES[team]} ${verb}`, detail: `${how}. The jungle is ${owner}.` };
}

export function countTaken(kinds: readonly PieceKind[]): { kind: PieceKind; count: number }[] {
  return KINDS.map((kind) => ({
    kind,
    count: kinds.filter((taken) => taken === kind).length,
  })).filter(({ count }) => count > 0);
}

export function takenText(kinds: readonly PieceKind[], team: Team): string {
  const losses = countTaken(kinds).map(
    ({ kind, count }) => `${count} ${plural(animalOf(kind, team), count)}`,
  );
  return `${TEAM_NAMES[team]} lost ${losses.length > 0 ? losses.join(", ") : "nobody"}`;
}

export function captionText({ pointed }: HudState): string {
  if (!pointed) return "";
  const { kind, team } = pointed;
  const animal = animalOf(kind, team);
  const article = kind === "king" || kind === "queen" ? "the" : "a";
  return `${animal.charAt(0).toUpperCase()}${animal.slice(1)}, ${article} ${kind}`;
}

function plural(animal: Animal, count: number): string {
  if (count === 1 || animal === "okapi") return animal;
  return animal === "lioness" ? "lionesses" : `${animal}s`;
}

export function turnsOf(moves: readonly string[]): [string, string][] {
  const turns: [string, string][] = [];
  for (let i = 0; i < moves.length; i += 2) turns.push([moves[i] ?? "", moves[i + 1] ?? ""]);
  return turns;
}
