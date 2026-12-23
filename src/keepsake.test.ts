import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGame } from "./chess/game.ts";
import { keepGame, keepHabits, keepSeated, loadGame, loadHabits, wasSeated } from "./keepsake.ts";

const kept = new Map<string, string>();
const visit = new Map<string, string>();
const shelf = (things: Map<string, string>) => ({
  getItem: (key: string) => things.get(key) ?? null,
  setItem: (key: string, value: string) => things.set(key, value),
  removeItem: (key: string) => things.delete(key),
});
beforeEach(() => {
  kept.clear();
  visit.clear();
  vi.stubGlobal("localStorage", shelf(kept));
  vi.stubGlobal("sessionStorage", shelf(visit));
});

const USUAL = { team: "pride", level: 2, own: null, pace: "calm", muted: false };

describe("what the browser keeps", () => {
  it("gives a game back as it was", () => {
    const game = createGame();
    game.play({ from: 52, to: 36 });
    const save = { team: "outcast", level: 4, own: 3, game: game.save() } as const;
    keepGame(save);
    expect(loadGame()).toEqual(save);
    keepGame(null);
    expect(loadGame()).toBeNull();
  });

  it.each([
    ["an unknown level", { team: "pride", level: 99, game: createGame().save() }],
    ["no team", { level: 2, game: createGame().save() }],
    ["no game", { team: "pride", level: 2 }],
    ["a broken game", { team: "pride", level: 2, game: { start: "nonsense", moves: [] } }],
    ["a number", 7],
  ])("ignores a save with %s", (_, save) => {
    kept.set("chess-5.6.game.v1", JSON.stringify(save));
    expect(loadGame()).toBeNull();
  });

  it("reads a game saved before computers could play each other", () => {
    const { team, level, game } = { team: "pride", level: 2, game: createGame().save() };
    kept.set("chess-5.6.game.v1", JSON.stringify({ team, level, game }));
    expect(loadGame()).toEqual({ team, level, own: null, game });
  });

  it("knows for this visit only that a game was going on", () => {
    expect(wasSeated()).toBe(false);
    keepSeated(true);
    expect(wasSeated()).toBe(true);
    expect(kept.size).toBe(0);
    keepSeated(false);
    expect(wasSeated()).toBe(false);
  });

  it("falls back to the usual for each broken habit", () => {
    expect(loadHabits()).toEqual(USUAL);
    kept.set("chess-5.6.habits.v1", JSON.stringify({ team: "outcast", level: 12, pace: "warp" }));
    expect(loadHabits()).toEqual({ ...USUAL, team: "outcast" });
    keepHabits({ team: "outcast", level: 6, own: 5, pace: "instant", muted: true });
    expect(loadHabits()).toEqual({
      team: "outcast",
      level: 6,
      own: 5,
      pace: "instant",
      muted: true,
    });
  });
});
