import { describe, expect, it } from "vitest";
import { LADDER, createPacer } from "./pacer.ts";

type FrameTime = (ratio: number, frame: number) => number;

function run(frameTime: FrameTime, frames: number, screenRatio = 2): number[] {
  const used: number[] = [];
  const pacer = createPacer((ratio) => used.push(ratio), screenRatio);
  let now = 0;
  for (let i = 0; i < frames; i++) {
    now += frameTime(used.at(-1) ?? 0, i);
    pacer.frame(now);
  }
  return used;
}

const heavy: FrameTime = (ratio) => 6 + ratio * ratio * 8;

describe("pacer", () => {
  it("keeps full sharpness while frames are quick", () => {
    expect(run(() => 16.7, 2000)).toEqual([2]);
    expect(run(() => 8.3, 2000)).toEqual([2]);
  });

  it("steps down until frames are quick enough", () => {
    expect(run(heavy, 900)).toEqual([2, 1.75, 1.5, 1.25, 1]);
    expect(run((ratio) => 8 + ratio * ratio * 3, 900)).toEqual([2, 1.75]);
  });

  it("goes back to full sharpness when stepping down never helped", () => {
    expect(run(() => 33.3, 1500)).toEqual([...LADDER, 2]);
  });

  it("starts at the screen's own sharpness", () => {
    expect(run(heavy, 900, 1.8)[0]).toBe(1.8);
    expect(run(() => 16.7, 100, 0.8)).toEqual([1]);
    expect(run(() => 16.7, 100, 3)).toEqual([2]);
  });

  it("ignores a pause, such as a switched tab", () => {
    expect(run((_ratio, frame) => (frame % 600 === 300 ? 5000 : 16.7), 6000)).toEqual([2]);
  });

  it("ignores pauses that follow each other", () => {
    const away: FrameTime = (_ratio, frame) => (frame > 300 && frame < 420 ? 1100 : 16.7);
    expect(run(away, 3000)).toEqual([2]);
  });

  it("still steps down when every frame is very slow", () => {
    expect(run((ratio) => 60 * ratio * ratio, 300).length).toBeGreaterThan(1);
    const uneven: FrameTime = (ratio, frame) => (ratio < 2 ? 45 : frame % 3 ? 100 : 116.7);
    expect(run(uneven, 400).length).toBeGreaterThan(1);
  });

  it("recovers from a slow spell that reached the floor", () => {
    let elapsed = 0;
    const used: number[] = [];
    const pacer = createPacer((ratio) => used.push(ratio), 2);
    while (elapsed < 600_000) {
      const spell = elapsed > 60_000 && elapsed < 90_000 ? 2.2 : 1;
      elapsed += (used.at(-1) === 2 ? 18.6 : 16.7) * spell;
      pacer.frame(elapsed);
    }
    expect(used).toContain(1);
    expect(used.at(-1)).toBe(1.75);
  });

  it("sharpens again once the slow spell is over", () => {
    const used = run((_ratio, frame) => (frame < 200 ? 25 : 12), 4000);
    expect(used.slice(0, 2)).toEqual([2, 1.75]);
    expect(used.at(-1)).toBe(2);
  });

  it("ignores the slow frames while the board warms up", () => {
    expect(run(() => 40, 80)).toEqual([2]);
  });
});
