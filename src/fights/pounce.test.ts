import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { type Kind, DT, beastOn, bumpy } from "../animals/testing.ts";
import { createBlood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import { pounce } from "./pounce.ts";
import { buried } from "./scene.ts";

function hunted(kind: Kind, from: { x: number; z: number }) {
  const hunter = beastOn(bumpy);
  const prey = beastOn(bumpy, { kind });
  const square = { x: 1, z: 1 };
  hunter.beast.put(from.x, from.z, Math.PI / 2, true);
  prey.beast.put(square.x, square.z, -Math.PI / 2, true);
  let stains = 0;
  const board = {
    heightAt: bumpy,
    step: () => undefined,
    bleed: () => (stains += 1),
  } as unknown as BoardView;
  const blood = createBlood(board);
  const script = (function* () {
    yield* pounce({
      hunter: hunter.beast,
      prey: prey.beast,
      square,
      board,
      blood,
      bury: () => true,
    });
    yield* buried(prey.beast, board);
  })();
  const { limp } = prey.beast;
  let seconds = 0;
  let deepest = Infinity;
  let longest = 0;
  let fastest = 0;
  const before = hunter.beast.spot(new THREE.Vector3());
  const after = new THREE.Vector3();
  script.next();
  while (seconds < 40) {
    seconds += DT;
    if (script.next(DT).done) break;
    blood.update(DT);
    hunter.beast.update(DT);
    prey.beast.update(DT);
    fastest = Math.max(fastest, hunter.beast.spot(after).distanceTo(before) / DT);
    before.copy(after);
    const hips = limp.point("hips");
    deepest = Math.min(deepest, hips.y - bumpy(hips.x, hips.z));
    longest = Math.max(longest, hips.distanceTo(limp.point("neck")));
  }
  return { hunter, prey, seconds, deepest, longest, fastest, stains: () => stains, square };
}

describe("a pounce", () => {
  it.each([
    { x: 1, z: 3 },
    { x: -1, z: 3 },
    { x: 5, z: 5 },
    { x: 1, z: -5 },
    { x: -7, z: 7 },
  ])("from $x, $z ends with the hunter on the square and the body gone", (from) => {
    const { hunter, prey, seconds, stains, square, fastest } = hunted("mongoose", from);
    expect(seconds).toBeLessThan(25);
    const at = hunter.beast.spot(new THREE.Vector3());
    expect(Math.hypot(at.x - square.x, at.z - square.z)).toBeLessThan(0.2);
    expect(fastest).toBeLessThan(6);
    expect(prey.group.parent).toBeNull();
    expect(stains()).toBeGreaterThan(50);
    for (const bone of hunter.bones.values()) expect(Number.isFinite(bone.quaternion.x)).toBe(true);
    for (const bone of prey.bones.values()) expect(Number.isFinite(bone.quaternion.x)).toBe(true);
  });

  it.each(["mongoose", "lion"] as const)(
    "neither stretches a %s nor drops it through the board",
    (kind) => {
      const { prey, longest, deepest } = hunted(kind, { x: 1, z: 3 });
      const { scale } = prey.beast.species;
      const [hips, neck] = ["hips", "neck1"].map((name) => {
        const at = new THREE.Vector3();
        for (let bone = prey.bones.get(name); bone; bone = prey.bones.get(bone.parent?.name ?? ""))
          at.x += bone.position.x;
        return at.x;
      });
      expect(longest).toBeLessThan(((neck ?? 0) - (hips ?? 0)) * scale * 1.35 + 0.1);
      expect(deepest).toBeGreaterThan(-0.02);
    },
  );
});
