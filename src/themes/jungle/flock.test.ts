import type * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { turnBetween } from "../../animals/blend.ts";
import { type Bird, HOME, ROOF, createFlock } from "./flock.ts";
import { BUILDS, NAMES, PERCHES } from "./testing.ts";

const DT = 1 / 30;

const hatch = () => createFlock(PERCHES, BUILDS, NAMES);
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
    expect(lowest).toBeGreaterThan(ROOF - 0.3);
  });

  it("move without a jump, from the first wingbeat to the landing", () => {
    const last = new Map<Bird, { at: THREE.Vector3; pitch: number; open: number }>();
    const widest = { at: 0, pitch: 0, open: 0 };
    run(hatch(), 1200, false, (bird) => {
      const before = last.get(bird);
      const { at, pitch, open } = bird;
      const near = Math.hypot(at.x, at.z) < 40;
      if (near && before) {
        widest.at = Math.max(widest.at, before.at.distanceTo(at));
        widest.pitch = Math.max(widest.pitch, Math.abs(pitch - before.pitch));
        if (bird.state.kind !== "flying")
          widest.open = Math.max(widest.open, Math.abs(open[0] - before.open));
      }
      if (bird.visible) last.set(bird, { at: at.clone(), pitch, open: open[0] });
      else last.delete(bird);
    });
    expect(widest.at).toBeLessThan(0.34);
    expect(widest.pitch).toBeLessThan(0.15);
    expect(widest.open).toBeLessThan(0.3);
  });

  it("keep their pairs together when they go", () => {
    const flock = hatch();
    const before = new Map<Bird, string>();
    let [together, apart] = [0, 0];
    run(flock, 1800, false, (bird) => {
      const { mate, state } = bird;
      if (!bird.leads && mate && state.kind === "poised" && before.get(bird) === "perched")
        if (mate.state.kind === "poised" || mate.state.kind === "flying") {
          const same = (mate.state.flight.perch === null) === (state.flight.perch === null);
          if (same) together += 1;
          else apart += 1;
        }
      before.set(bird, state.kind);
    });
    expect(together).toBeGreaterThan(10);
    expect(apart).toBeLessThan(together / 8);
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

  it("leave one after another, whatever they were doing when the storm came", () => {
    for (let start = 0; start < 40; start++) {
      const flock = hatch();
      run(flock, 20 + start * 0.7, false);
      const sat = flock.birds.filter(({ state }) => state.kind === "perched");
      const left = new Map<Bird, number>();
      run(flock, 26, true, (bird, seconds) => {
        if (bird.state.kind !== "perched" && !left.has(bird)) left.set(bird, seconds);
      });
      expect(flock.birds.every(({ visible }) => !visible)).toBe(true);
      if (sat.length < 3) continue;
      const gone = sat.map((bird) => left.get(bird)!);
      expect(Math.max(...gone)).toBeLessThan(5);
      expect(Math.max(...gone) - Math.min(...gone)).toBeGreaterThan(0.2);
    }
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
