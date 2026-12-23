import { describe, expect, it } from "vitest";
import { createOpponent, SearchCancelled, type ThinkingWorker } from "./opponent.ts";
import { START_FEN, Position, coordinates } from "./rules.ts";
import { think, type ThinkReply, type ThinkRequest } from "./worker.ts";

class HeldWorker implements ThinkingWorker {
  onmessage: ((event: MessageEvent<ThinkReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly requests: ThinkRequest[] = [];
  terminated = false;

  postMessage(request: ThinkRequest): void {
    this.requests.push(structuredClone(request));
  }

  terminate(): void {
    this.terminated = true;
  }

  answer(index = this.requests.length - 1): void {
    const request = this.requests[index];
    if (!request) throw new Error("Nothing was asked");
    this.onmessage?.({ data: structuredClone(think(request)) } as MessageEvent<ThinkReply>);
  }
}

function setup(patienceMs?: number) {
  const workers: HeldWorker[] = [];
  const opponent = createOpponent({
    seed: 5,
    ...(patienceMs !== undefined && { patienceMs }),
    startWorker: () => {
      const worker = new HeldWorker();
      workers.push(worker);
      return worker;
    },
  });
  const worker = (index: number) => {
    const found = workers[index];
    if (!found) throw new Error(`Worker ${index} never started`);
    return found;
  };
  return { opponent, workers, worker };
}

describe("the opponent", () => {
  it("answers with a legal move and keeps its worker", async () => {
    const { opponent, workers, worker } = setup();
    const first = opponent.choose(START_FEN, 1);
    worker(0).answer();
    const legal = new Position().legalMoves().map(coordinates);
    expect(legal).toContain(coordinates(await first));
    const hint = opponent.hint({ start: START_FEN, moves: ["e2e4"] }, 30);
    worker(0).answer();
    expect((await hint).side).toBe("black");
    expect(workers).toHaveLength(1);
  });

  it("stops a cancelled search and starts afresh", async () => {
    const { opponent, worker } = setup();
    const stale = opponent.choose(START_FEN, 1);
    opponent.cancel();
    await expect(stale).rejects.toBeInstanceOf(SearchCancelled);
    expect(worker(0).terminated).toBe(true);
    worker(0).answer();
    const next = opponent.choose(START_FEN, 1);
    worker(1).answer();
    await expect(next).resolves.toHaveProperty("side", "white");
  });

  it("lets a newer question replace the older one", async () => {
    const { opponent, worker } = setup();
    const older = opponent.choose(START_FEN, 1);
    const newer = opponent.hint(START_FEN, 30);
    await expect(older).rejects.toBeInstanceOf(SearchCancelled);
    worker(1).answer();
    await expect(newer).resolves.toHaveProperty("side", "white");
  });

  it("passes on errors", async () => {
    const { opponent, worker } = setup();
    const broken = opponent.choose("nonsense", 1);
    worker(0).answer();
    await expect(broken).rejects.toThrow("FEN");
  });

  it("gives up on a worker that never answers and starts another", async () => {
    const { opponent, worker } = setup(5);
    await expect(opponent.choose(START_FEN, 1)).rejects.toThrow("never answered");
    expect(worker(0).terminated).toBe(true);
    const next = opponent.choose(START_FEN, 1);
    worker(1).answer();
    await expect(next).resolves.toHaveProperty("side", "white");
  });

  it("refuses to think after it is disposed", async () => {
    const { opponent, worker } = setup();
    const stale = opponent.choose(START_FEN, 1);
    opponent.dispose();
    await expect(stale).rejects.toBeInstanceOf(SearchCancelled);
    expect(worker(0).terminated).toBe(true);
    await expect(opponent.choose(START_FEN, 1)).rejects.toThrow("gone");
  });
});
