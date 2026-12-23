import { restoreGame } from "./chess/game.ts";
import { LEVELS } from "./chess/levels.ts";
import type { Save } from "./match/match.ts";
import type { Contest, Pace, Team } from "./ui/hud.ts";

const GAME = "chess-5.6.game.v1";
const HABITS = "chess-5.6.habits.v1";
const SEATED = "chess-5.6.seated.v1";

export interface Habits extends Contest {
  pace: Pace;
  muted: boolean;
}

const USUAL: Habits = { team: "pride", level: 2, own: null, pace: "calm", muted: false };

const read = (key: string, shelf: () => Storage = () => localStorage): unknown => {
  try {
    return JSON.parse(shelf().getItem(key) ?? "null");
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown, shelf: () => Storage = () => localStorage) => {
  try {
    shelf().removeItem(key);
    if (value !== null) shelf().setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
};

const TEAMS: readonly unknown[] = ["pride", "outcast"] satisfies Team[];
const PACES: readonly unknown[] = ["calm", "swift", "instant"] satisfies Pace[];
const isTeam = (value: unknown): value is Team => TEAMS.includes(value);
const isLevel = (value: unknown): value is number => LEVELS.some(({ id }) => id === value);
const ownLevel = (value: unknown) => (isLevel(value) ? value : null);
const isPace = (value: unknown): value is Pace => PACES.includes(value);

export const loadGame = (): Save | null => {
  const save = read(GAME) as Partial<Save> | null;
  if (!save?.game || !isTeam(save.team) || !isLevel(save.level)) return null;
  const { team, level, game } = save;
  const own = ownLevel(save.own);
  try {
    return restoreGame(game).isOver() ? null : { team, level, own, game };
  } catch {
    return null;
  }
};
export const keepGame = (save: Save | null) => {
  write(GAME, save);
};
export const loadHabits = (): Habits => {
  const kept = (read(HABITS) ?? {}) as Partial<Record<keyof Habits, unknown>>;
  return {
    team: isTeam(kept.team) ? kept.team : USUAL.team,
    level: isLevel(kept.level) ? kept.level : USUAL.level,
    own: ownLevel(kept.own),
    pace: isPace(kept.pace) ? kept.pace : USUAL.pace,
    muted: kept.muted === true,
  };
};
export const keepHabits = (habits: Habits) => {
  write(HABITS, habits);
};
export const wasSeated = () => read(SEATED, () => sessionStorage) === true;
export const keepSeated = (seated: boolean) => {
  write(SEATED, seated || null, () => sessionStorage);
};
