import { describe, expect, it } from "vitest";
import { LADDER, createPacer } from "./pacer.ts";

type FrameTime = (detail: number, frame: number) => number;

function run(frameTime: FrameTime, frames: number): number[] {
  const used: number[] = [];
  const pacer = createPacer((detail) => used.push(detail));
  let now = 0;
  for (let i = 0; i < frames; i++) {
    now += frameTime(used.at(-1) ?? 0, i);
    pacer.frame(now);
  }
  return used;
}

const heavy: FrameTime = (detail) => 6 + detail * detail * 40;

describe("pacer", () => {
  it("keeps full sharpness while frames are quick", () => {
    expect(run(() => 16.7, 2000)).toEqual([1]);
    expect(run(() => 8.3, 2000)).toEqual([1]);
  });

  it("steps down until frames are quick enough", () => {
    expect(run(heavy, 900)).toEqual(LADDER);
    expect(run((detail) => 8 + detail * detail * 12, 900)).toEqual(LADDER.slice(0, 2));
  });

  it("goes back to full sharpness when stepping down never helped", () => {
    expect(run(() => 33.3, 1500)).toEqual([...LADDER, 1]);
  });

  it("ignores a pause, such as a switched tab", () => {
    expect(run((_detail, frame) => (frame % 600 === 300 ? 5000 : 16.7), 6000)).toEqual([1]);
  });

  it("ignores pauses that follow each other", () => {
    const away: FrameTime = (_detail, frame) => (frame > 300 && frame < 420 ? 1100 : 16.7);
    expect(run(away, 3000)).toEqual([1]);
  });

  it("still steps down when every frame is very slow", () => {
    expect(run((detail) => 240 * detail * detail, 300).length).toBeGreaterThan(1);
    const uneven: FrameTime = (detail, frame) => (detail < 1 ? 45 : frame % 3 ? 100 : 116.7);
    expect(run(uneven, 400).length).toBeGreaterThan(1);
  });

  it("recovers from a slow spell that reached the floor", () => {
    let elapsed = 0;
    const used: number[] = [];
    const pacer = createPacer((detail) => used.push(detail));
    while (elapsed < 600_000) {
      const spell = elapsed > 60_000 && elapsed < 90_000 ? 2.2 : 1;
      elapsed += (used.at(-1) === 1 ? 18.6 : 16.7) * spell;
      pacer.frame(elapsed);
    }
    expect(used).toContain(LADDER.at(-1));
    expect(used.at(-1)).toBe(LADDER[1]);
  });

  it("sharpens again once the slow spell is over", () => {
    const used = run((_detail, frame) => (frame < 200 ? 25 : 12), 4000);
    expect(used.slice(0, 2)).toEqual(LADDER.slice(0, 2));
    expect(used.at(-1)).toBe(1);
  });

  it("ignores the slow frames while the board warms up", () => {
    expect(run(() => 40, 80)).toEqual([1]);
  });
});
