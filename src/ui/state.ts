import type { PieceKind } from "../chess/rules.ts";

export type Team = "pride" | "outcast";
export type Pace = "calm" | "swift" | "instant";
export type Player = "you" | "rival";
export type Promotion = "queen" | "rook" | "bishop" | "knight";

export interface HudState {
  phase: "title" | "playing" | "over";
  parading: boolean;
  taunting: boolean;
  team: Team;
  level: number;
  turn: Player;
  thinking: boolean;
  busy: boolean;
  check: Player | null;
  result: { winner: Player | null; how: string } | null;
  moves: readonly string[];
  taken: Record<Team, readonly PieceKind[]>;
  canUndo: boolean;
  canHint: boolean;
  promoting: boolean;
  pointed: { kind: PieceKind; team: Team } | null;
  pace: Pace;
  muted: boolean;
  saved: boolean;
}

export interface HudActions {
  chooseSide(team: Team): void;
  start(choice: { team: Team; level: number }): void;
  resume(): void;
  quit(): void;
  undo(): void;
  hint(): void;
  taunt(): void;
  promote(kind: Promotion | null): void;
  setPace(pace: Pace): void;
  setMuted(muted: boolean): void;
  turnView(): void;
}

export interface Screen {
  readonly element: HTMLElement;
  update(state: HudState): void;
}
