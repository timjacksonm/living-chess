import { describe, expect, it } from "vitest";
import { seeded } from "./seeded.ts";
import { courseOf } from "./course.ts";
import { BEAT, LEDGER, MOST, createRunoff, densityOf } from "./runoff.ts";

const PACE = 0.6;
const LINES = [-8, -6, -4, -2, 0, 2, 4, 6, 8];
const beside = (at: number) => Math.min(...LINES.map((line) => Math.abs(at - line)));
const heightAt = (x: number, z: number) => {
  const onBoard = Math.max(Math.abs(x), Math.abs(z)) < 8.13;
  const channel = onBoard ? Math.min(beside(x), beside(z)) : Infinity;
  const spout = x > 7.9 ? Math.abs(z - 2) - 0.12 : Infinity;
  return Math.min(channel, spout) < 0.13 ? -0.18 : 0.1;
};
const course = courseOf(heightAt, -0.075, PACE);

function flowing(random = seeded(5)) {
  const runoff = createRunoff(course, random);
  let now = 0;
  const run = (seconds: number, rain = 0, each: () => void = () => undefined) => {
    for (let past = 0; past < seconds; past += 1 / 30) {
      now += 1 / 30;
      runoff.update(1 / 30, now, rain);
      each();
    }
  };
  const fallen = () => runoff.ledger.reduce((sum, one) => sum + one, 0);
  return { runoff, run, fallen, now: () => now };
}

describe("the course of the water", () => {
  it("leads from every channel to the falls", () => {
    for (const x of [-8, -5, 0, 3, 8])
      for (const z of LINES) {
        const { runoff, run, fallen } = flowing();
        for (let i = 0; i < 4; i++) runoff.pour(x, z, 1);
        const start = course.leftAt(x, z);
        expect(start).toBeLessThan(30);
        run(3);
        for (const parcel of runoff.parcels)
          expect(course.leftAt(parcel.x, parcel.z)).toBeLessThan(Math.max(0.3, start - 0.4));
        let most = 0;
        run(70, 0, () => {
          most = Math.max(most, fallen());
        });
        expect(most).toBeGreaterThan(0);
      }
  });

  it("knows the water nearest to a spot on the stone", () => {
    expect(course.waterNear(1.7, 0.8)).toEqual({ x: 2, z: 0.8 });
    expect(course.waterNear(-3.1, -4.4)).toEqual({ x: -3.1, z: -4 });
    expect(course.waterNear(4.02, 1)).toEqual({ x: 4.02, z: 1 });
    expect(course.waterNear(12, 12)).toBeNull();
  });
});

describe("blood in the water", () => {
  it("stays in the channels, reaches the falls and is gone within a minute", () => {
    const { runoff, run, fallen } = flowing();
    for (let i = 0; i < 40; i++) runoff.pour(4, 5, 0.6);
    let first = Infinity;
    let past = 0;
    run(60, 0, () => {
      past += 1 / 30;
      if (first === Infinity && fallen() > 0) first = past;
      for (const { x, z } of runoff.parcels) expect(course.isWet(x, z)).toBe(true);
    });
    expect(first).toBeGreaterThan(5);
    expect(first).toBeLessThan(25);
    expect(runoff.parcels).toHaveLength(0);
    run(LEDGER * BEAT);
    expect(fallen()).toBe(0);
  });

  it.each([30, 60, 120])("never stands still at a ragged bank, at %i frames a second", (fps) => {
    const ragged = (x: number, z: number) =>
      heightAt(x + 0.05 * Math.sin(z * 31) + 0.03 * Math.sin(z * 83), z + 0.05 * Math.sin(x * 37));
    const banks = courseOf(ragged, -0.075, PACE);
    const runoff = createRunoff(banks, seeded(11));
    for (let x = -8; x <= 8; x += 0.37)
      for (const z of LINES) if (banks.isWet(x, z)) runoff.pour(x, z, 1);
    const poured = runoff.parcels.length;
    expect(poured).toBeGreaterThan(300);
    const best = new Map(runoff.parcels.map((one) => [one, { left: Infinity, since: 0 }]));
    let longest = 0;
    for (let now = 0; now < 30; now += 1 / fps) {
      runoff.update(1 / fps, now, 0);
      for (const one of runoff.parcels) {
        const mark = best.get(one)!;
        const left = banks.leftAt(one.x, one.z);
        if (left < mark.left - 0.02) best.set(one, { left, since: now });
        else longest = Math.max(longest, now - mark.since);
      }
    }
    expect(longest).toBeLessThan(2.5);
  });

  it("dries on the stone, so a late shower washes nothing off", () => {
    const { runoff, run } = flowing();
    for (let i = 0; i < 40; i++) runoff.stain(1, 1, 0.6);
    run(600);
    run(8, 0.9);
    expect(runoff.parcels).toHaveLength(0);
  });

  it("thins on its way, so blood from afar barely tints the falls", () => {
    const poured = (x: number, z: number) => {
      const { runoff, run, fallen } = flowing();
      for (let i = 0; i < 40; i++) runoff.pour(x, z, 0.6);
      let most = 0;
      run(70, 0, () => {
        most = Math.max(most, fallen());
      });
      return most;
    };
    expect(poured(-8, -8)).toBeLessThan(0.25 * poured(7, 2));
  });

  it("seeps from a stain beside the water, and from the rest only in the rain", () => {
    const near = flowing();
    near.runoff.stain(1.85, 1, 0.6);
    const far = flowing();
    for (let i = 0; i < 20; i++) far.runoff.stain(1, 1, 0.6);
    let seeped = 0;
    near.run(8, 0, () => {
      seeped = Math.max(seeped, near.runoff.parcels.length);
    });
    expect(seeped).toBeGreaterThan(0);
    far.run(5);
    expect(far.runoff.parcels).toHaveLength(0);
    far.run(4, 0.9);
    expect(far.runoff.parcels.length).toBeGreaterThan(0);
  });

  it("never holds more than it can draw", () => {
    const { runoff, run } = flowing();
    for (let i = 0; i < MOST; i++) runoff.pour(0, 1, 0.6);
    run(0.1);
    expect(runoff.parcels.length).toBeLessThanOrEqual(MOST);
    for (const parcel of runoff.parcels) expect(densityOf(parcel)).toBeGreaterThan(0);
  });
});
