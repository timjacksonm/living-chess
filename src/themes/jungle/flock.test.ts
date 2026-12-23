import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { turnBetween } from "../../animals/blend.ts";
import type { BirdFrame, PerchSpot } from "./assets.ts";
import { buildOf, perchesOf } from "./birds.ts";
import { type Bird, type BirdName, type Build, HOME, ROOF, createFlock } from "./flock.ts";

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../public/assets/jungle/${name}`, import.meta.url), "utf8"),
  ) as unknown;
const { perch_spots: spots } = read("placements.json") as { perch_spots: PerchSpot[] };
const frames = read("birds.json") as Record<BirdName, BirdFrame>;
const builds = Object.fromEntries(
  Object.entries(frames).map(([name, frame]) => [name, buildOf(frame)]),
) as Record<BirdName, Build>;
const NAMES = ["parrot", "parrot", "turaco", "turaco", "hornbill"] as const;
const DT = 1 / 30;

const hatch = () => createFlock(perchesOf(spots), builds, NAMES);
type Watcher = (bird: Bird, seconds: number) => void;

function run(flock: ReturnType<typeof hatch>, seconds: number, stormy: boolean, watch?: Watcher) {
  for (let frame = 0; frame < seconds / DT; frame++) {
    flock.update(DT, stormy);
    if (watch) for (const bird of flock.birds) watch(bird, frame * DT);
  }
}

describe("the birds", () => {
  it("fly above the animals wherever they cross the board", () => {
    let lowest = Infinity;
    run(hatch(), 600, false, ({ state, at }) => {
      if (state.kind === "flying" && Math.max(Math.abs(at.x), Math.abs(at.z)) < 8.4)
        lowest = Math.min(lowest, at.y);
    });
    expect(lowest).toBeGreaterThan(ROOF - 0.5);
  });

  it("move without a jump, from the first wingbeat to the landing", () => {
    const last = new Map<Bird, THREE.Vector3>();
    let widest = 0;
    run(hatch(), 600, false, (bird) => {
      const before = last.get(bird);
      if (bird.visible && before) widest = Math.max(widest, before.distanceTo(bird.at));
      if (bird.visible) last.set(bird, bird.at.clone());
      else last.delete(bird);
    });
    expect(widest).toBeLessThan(0.34);
  });

  it("land now and then, fly at many heights, and never share a perch", () => {
    const landed = new Set<string>();
    const heights: number[] = [];
    let shared = 0;
    const flock = hatch();
    run(flock, 600, false, (bird) => {
      const { state } = bird;
      if (state.kind === "flying" && Math.hypot(bird.at.x, bird.at.z) < 20) heights.push(bird.at.y);
      if (state.kind !== "perched") return;
      landed.add(`${bird.name} ${String(state.perch.at.x)}`);
      shared += flock.birds.filter(
        (other) =>
          other !== bird && other.state.kind === "perched" && other.state.perch === state.perch,
      ).length;
    });
    heights.sort((a, b) => a - b);
    expect(landed.size).toBeGreaterThan(8);
    expect(shared).toBe(0);
    expect(
      heights.at(Math.floor(heights.length * 0.95))! - heights[Math.floor(heights.length * 0.05)]!,
    ).toBeGreaterThan(4);
  });

  it("leave when a storm gathers, stay away, and come back after it", () => {
    const flock = hatch();
    run(flock, 40, false);
    run(flock, 26, true);
    expect(flock.birds.filter(({ visible }) => visible)).toEqual([]);
    run(flock, 60, true, ({ visible }) => {
      expect(visible).toBe(false);
    });
    const back = new Map<Bird, number>();
    run(flock, 45, false, (bird, seconds) => {
      if (bird.visible && !back.has(bird)) back.set(bird, seconds);
    });
    expect(back.size).toBe(NAMES.length);
    expect(Math.max(...back.values()) - Math.min(...back.values())).toBeGreaterThan(2);
  });

  it("scatter from a heavy step close by, and only then", () => {
    const flock = hatch();
    const sitting = () => flock.birds.filter(({ state }) => state.kind === "perched");
    while (sitting().length === 0) run(flock, 1, false);
    run(flock, 1.2, false);
    const bird = sitting()[0]!;
    if (bird.state.kind !== "perched") throw new Error("nobody sat down");
    bird.state.left = 30;
    const { at } = bird.state.perch;
    flock.startle(-at.x, -at.z, 1);
    flock.startle(at.x, at.z, 0.05);
    run(flock, 0.6, false);
    expect(bird.state.kind).toBe("perched");
    flock.startle(at.x + 1, at.z, 1);
    run(flock, 1.2, false);
    expect(bird.state.kind).toBe("flying");
  });

  it("turn no tighter than their wings allow", () => {
    const last = new Map<Bird, number>();
    let sharpest = 0;
    run(hatch(), 600, false, (bird) => {
      const before = last.get(bird);
      if (bird.state.kind !== "flying") last.delete(bird);
      else {
        if (before !== undefined)
          sharpest = Math.max(sharpest, Math.abs(turnBetween(before, bird.heading)) / DT);
        last.set(bird, bird.heading);
      }
    });
    expect(sharpest).toBeLessThan(3.6);
  });

  it("vanish only out in the trees", () => {
    const seen = new Map<Bird, number>();
    run(hatch(), 600, false, (bird) => {
      const far = Math.hypot(bird.at.x, bird.at.z);
      if (!bird.visible && seen.has(bird)) expect(far).toBeGreaterThan(HOME - 1);
      if (bird.visible) seen.set(bird, far);
      else seen.delete(bird);
    });
  });
});
