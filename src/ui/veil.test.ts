import { describe, expect, it } from "vitest";
import { createGrowth } from "./veil.ts";

const DT = 1 / 60;

function watch(reaches: Record<number, number>, seconds: number) {
  const growth = createGrowth();
  const seen: number[] = [];
  for (let frame = 0; frame < seconds * 60; frame++) {
    const share = reaches[frame];
    if (share !== undefined) growth.reach(share);
    seen.push(growth.step(DT));
  }
  return seen;
}

describe("the count on the loading screen", () => {
  it("only ever climbs, and never in a leap", () => {
    const seen = watch({ 0: 0.1, 20: 0.35, 21: 0.2, 60: 0.8, 61: 0.97, 200: 1 }, 6);
    for (const [i, share] of seen.entries()) {
      const step = share - (seen[i - 1] ?? 0);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.016);
    }
    expect(seen.at(-1)).toBe(1);
  });

  it("keeps creeping while nothing arrives, but promises little", () => {
    const seen = watch({ 0: 0.5 }, 20);
    expect(seen[60 * 4]).toBeGreaterThan(seen[60 * 2]! + 0.002);
    expect(seen[60 * 10]).toBeGreaterThan(seen[60 * 6]! + 0.002);
    expect(seen.at(-1)).toBeLessThan(0.54);
  });

  it("holds the last percent back until everything is ready", () => {
    expect(watch({ 0: 0.995 }, 30).at(-1)).toBeLessThanOrEqual(0.99);
  });
});
