import { describe, expect, it } from "vitest";
import type { Ears, Noise } from "../../sound/noises.ts";
import { EVERY, createChorus } from "./chorus.ts";
import { type Bird, createFlock } from "./flock.ts";
import { BUILDS, NAMES, PERCHES } from "./testing.ts";

const DT = 1 / 30;

function listen(minutes: number, stormy: boolean, watch?: (birds: readonly Bird[]) => void) {
  const heard: { noise: Noise; seconds: number; loud: number }[] = [];
  let seconds = 0;
  const ears: Ears = {
    hear: (noise, _at, loud) => {
      heard.push({ noise, seconds, loud });
      return () => undefined;
    },
  };
  const flock = createFlock(PERCHES, BUILDS, NAMES);
  const chorus = createChorus(flock.birds);
  for (; seconds < minutes * 60; seconds += DT) {
    flock.update(DT, stormy);
    chorus(DT, stormy, ears);
    watch?.(flock.birds);
  }
  return heard;
}

describe("the birds' calls", () => {
  it("come every few minutes, softly, from all of them", () => {
    const heard = listen(120, false);
    expect(heard.length).toBeGreaterThan(120 / 4);
    expect(heard.length).toBeLessThan(120);
    expect(Math.max(...heard.map(({ loud }) => loud))).toBeLessThan(0.3);
    expect(new Set(heard.map(({ noise }) => noise)).size).toBeGreaterThan(2);
    const gaps = heard.slice(1).map(({ seconds }, i) => seconds - heard[i]!.seconds);
    const short = gaps.filter((gap) => gap < EVERY[0] - 10);
    expect(short.every((gap) => gap < 6)).toBe(true);
  });

  it("open the beak that makes them", () => {
    let widest = 0;
    let since = Infinity;
    let calls = 0;
    const flock = createFlock(PERCHES, BUILDS, NAMES);
    const chorus = createChorus(flock.birds);
    const ears: Ears = {
      hear: (noise) => {
        if (noise === "hornbill_wings") return () => undefined;
        since = 0;
        calls += 1;
        return () => undefined;
      },
    };
    for (let i = 0; i < (30 * 60) / DT; i++) {
      flock.update(DT, false);
      chorus(DT, false, ears);
      since += DT;
      if (since < 0.7) widest = Math.max(widest, ...flock.birds.map(({ gape }) => gape));
    }
    expect(calls).toBeGreaterThan(4);
    expect(widest).toBeGreaterThan(0.6);
  });

  it("break off when the bird is scared up", () => {
    const flock = createFlock(PERCHES, BUILDS, NAMES);
    const chorus = createChorus(flock.birds);
    let [called, cut] = [0, 0];
    let since = Infinity;
    const ears: Ears = {
      hear: (noise) => {
        if (noise === "hornbill_wings" || noise === "wings_flutter") return () => undefined;
        called += 1;
        since = 0;
        return () => {
          cut += 1;
          expect(since).toBeLessThan(2.9);
        };
      },
    };
    for (let i = 0; i < (30 * 60) / DT; i++) {
      flock.update(DT, false);
      chorus(DT, false, ears);
      since += DT;
      if (since < 0.1)
        for (const { state } of flock.birds)
          if (state.kind === "perched") flock.startle(state.perch.at.x, state.perch.at.z, 1);
    }
    expect(called).toBeGreaterThan(4);
    expect(cut).toBeGreaterThan(called / 2);
  });

  it("keep the beak shut while nothing can be heard, and try again soon", () => {
    const flock = createFlock(PERCHES, BUILDS, NAMES);
    const chorus = createChorus(flock.birds);
    let [tries, widest] = [0, 0];
    const ears: Ears = {
      hear: () => {
        tries += 1;
        return undefined;
      },
    };
    for (let i = 0; i < (10 * 60) / DT; i++) {
      flock.update(DT, false);
      chorus(DT, false, ears);
      widest = Math.max(widest, ...flock.birds.map(({ gape }) => gape));
    }
    expect(tries).toBeGreaterThan(10);
    expect(widest).toBeLessThan(0.6);
  });

  it("stop in a storm", () => {
    expect(listen(20, true)).toEqual([]);
  });

  it("give way to a flutter when a heavy step scares them up, once in a while", () => {
    const heard: Noise[] = [];
    const flock = createFlock(PERCHES, BUILDS, NAMES);
    const chorus = createChorus(flock.birds);
    const ears: Ears = {
      hear: (noise) => {
        heard.push(noise);
        return () => undefined;
      },
    };
    for (let i = 0; i < 20 / DT; i++) {
      flock.update(DT, false);
      chorus(DT, false, ears);
      for (const { state } of flock.birds)
        if (state.kind === "perched") flock.startle(state.perch.at.x, state.perch.at.z, 1);
    }
    expect(heard.filter((noise) => noise === "wings_flutter")).toHaveLength(1);
  });
});
