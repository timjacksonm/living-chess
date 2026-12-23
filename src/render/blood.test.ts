import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { createBlood } from "./blood.ts";

function bleeding(water: { x: number; z: number } | null) {
  const marks: { x: number; z: number; past: number; depth: number }[] = [];
  let past = 0;
  const blood = createBlood({
    heightAt: () => 0,
    waterNear: () => water,
    bleed: (x, z, _, depth) => marks.push({ x, z, past, depth }),
  });
  const run = (seconds: number, dt = 1 / 60) => {
    for (const end = past + seconds; past < end; past += dt) blood.update(dt);
  };
  return { blood, marks, run };
}

describe("a trickle", () => {
  it("creeps over the stone to the water, pours for a while and stops", () => {
    const { blood, marks, run } = bleeding({ x: 2, z: 1 });
    blood.trickle(new THREE.Vector3(1, 0.4, 0.9), 1);
    run(1);
    const reached = Math.max(...marks.map(({ x }) => x));
    expect(reached).toBeGreaterThan(1.02);
    expect(reached).toBeLessThan(1.6);
    run(30);
    const away = ({ x, z }: { x: number; z: number }) => Math.hypot(x - 2, z - 1);
    const pouring = marks.filter((mark) => away(mark) < 0.08);
    expect(pouring.length).toBeGreaterThan(40);
    for (const [i, { x, z }] of marks.entries()) {
      const before = marks[i - 1];
      if (before) expect(Math.hypot(x - before.x, z - before.z)).toBeLessThan(0.2);
    }
    const last = marks.at(-1)!.past;
    expect(last).toBeLessThan(20);
  });

  it("sends far more blood from an elephant than from a mongoose", () => {
    const shed = (size: number, dt?: number) => {
      const { blood, marks, run } = bleeding({ x: 2, z: 1 });
      blood.trickle(new THREE.Vector3(1.95, 0, 1), size);
      run(30, dt);
      return marks.reduce((sum, { depth }) => sum + depth, 0);
    };
    expect(shed(1.8)).toBeGreaterThan(5 * shed(0.28));
    expect(shed(1, 0.1)).toBeGreaterThan(0.9 * shed(1));
  });

  it("stays away where there is no water near", () => {
    const { blood, marks, run } = bleeding(null);
    blood.trickle(new THREE.Vector3(0, 0, 0), 1);
    run(5);
    expect(marks).toHaveLength(0);
  });
});
