import { positionOf, type SavedGame } from "./game.ts";
import { bestMove, chooseMove, levelNumbered } from "./levels.ts";
import type { Move } from "./rules.ts";
import { Searcher } from "./search.ts";

export type ThinkRequest =
  | {
      readonly id: number;
      readonly kind: "choose";
      readonly source: string | SavedGame;
      readonly level: number;
      readonly seed: number;
    }
  | {
      readonly id: number;
      readonly kind: "hint";
      readonly source: string | SavedGame;
      readonly timeMs: number;
    };

export type ThinkReply =
  { readonly id: number; readonly move: Move } | { readonly id: number; readonly error: string };

let searcher: Searcher | null = null;

export function think(request: ThinkRequest): ThinkReply {
  const { id } = request;
  try {
    searcher ??= new Searcher();
    const position = positionOf(request.source);
    const move =
      request.kind === "choose"
        ? chooseMove(searcher, position, levelNumbered(request.level), { seed: request.seed })
        : bestMove(searcher, position, { timeMs: request.timeMs });
    return { id, move };
  } catch (error) {
    return { id, error: error instanceof Error ? error.message : String(error) };
  }
}

if (typeof self !== "undefined") {
  self.addEventListener("message", ({ data }: MessageEvent<ThinkRequest>) => {
    self.postMessage(think(data));
  });
}
