import type { SavedGame } from "./game.ts";
import type { Move } from "./rules.ts";
import type { ThinkReply, ThinkRequest } from "./worker.ts";

export interface ThinkingWorker {
  onmessage: ((event: MessageEvent<ThinkReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(request: ThinkRequest): void;
  terminate(): void;
}

export interface OpponentOptions {
  readonly seed?: number;
  readonly startWorker?: () => ThinkingWorker;
  readonly patienceMs?: number;
}

export interface Opponent {
  choose(source: string | SavedGame, level: number): Promise<Move>;
  hint(source: string | SavedGame, timeMs?: number): Promise<Move>;
  cancel(): void;
  dispose(): void;
}

export class SearchCancelled extends Error {
  override readonly name = "SearchCancelled";
}

interface Pending {
  readonly id: number;
  readonly resolve: (move: Move) => void;
  readonly reject: (error: Error) => void;
  readonly alarm: ReturnType<typeof setTimeout>;
}

type Question = ThinkRequest extends infer Request
  ? Request extends ThinkRequest
    ? Omit<Request, "id">
    : never
  : never;

const HINT_MS = 700;
const PATIENCE_MS = 15_000;

const startModuleWorker = (): ThinkingWorker =>
  new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

export function createOpponent(options: OpponentOptions = {}): Opponent {
  const { startWorker = startModuleWorker, patienceMs = PATIENCE_MS } = options;
  let seed = options.seed ?? Math.floor(Math.random() * 0x7fffffff);
  let worker: ThinkingWorker | null = null;
  let pending: Pending | null = null;
  let nextId = 1;
  let disposed = false;

  const stopWorker = () => {
    if (!worker) return;
    worker.onmessage = null;
    worker.onerror = null;
    worker.terminate();
    worker = null;
  };

  const abandon = (error: Error) => {
    if (!pending) return;
    const { reject, alarm } = pending;
    clearTimeout(alarm);
    pending = null;
    stopWorker();
    reject(error);
  };

  const ready = (): ThinkingWorker => {
    if (worker) return worker;
    worker = startWorker();
    worker.onmessage = ({ data }) => {
      if (pending?.id !== data.id) return;
      const { resolve, reject, alarm } = pending;
      clearTimeout(alarm);
      pending = null;
      if ("move" in data) resolve(data.move);
      else reject(new Error(data.error));
    };
    worker.onerror = (event) => {
      abandon(new Error(event.message || "The opponent's worker failed"));
      stopWorker();
    };
    return worker;
  };

  const ask = (question: Question): Promise<Move> => {
    if (disposed) return Promise.reject(new Error("The opponent is gone"));
    abandon(new SearchCancelled("A newer search replaced this one"));
    return new Promise<Move>((resolve, reject) => {
      const id = nextId++;
      const alarm = setTimeout(() => {
        abandon(new Error("The opponent never answered"));
      }, patienceMs);
      pending = { id, resolve, reject, alarm };
      ready().postMessage({ ...question, id });
    });
  };

  return {
    choose: (source, level) => ask({ kind: "choose", source, level, seed: seed++ }),
    hint: (source, timeMs = HINT_MS) => ask({ kind: "hint", source, timeMs }),
    cancel: () => abandon(new SearchCancelled("The search was cancelled")),
    dispose() {
      disposed = true;
      abandon(new SearchCancelled("The opponent was disposed"));
      stopWorker();
    },
  };
}
