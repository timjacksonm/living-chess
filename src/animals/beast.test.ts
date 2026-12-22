import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { DT, beastOn, bumpy, run } from "./testing.ts";

describe.each(["lion", "mongoose"] as const)("the %s", (kind) => {
  it("never slides a paw that is on the ground, from sitting to walking to sitting", () => {
    const { beast, steps } = beastOn(bumpy, { kind });
    beast.put(-3, 1, 0, true);
    beast.walkTo(3, 3, Math.PI / 2);
    const last = beast.feet.map((foot) => ({ x: foot.at.x, z: foot.at.z, down: !foot.lifted }));
    let worst = 0;
    run(beast, 14, () => {
      beast.feet.forEach((foot, i) => {
        const before = last[i];
        if (before?.down && !foot.lifted)
          worst = Math.max(worst, Math.hypot(foot.at.x - before.x, foot.at.z - before.z));
        last[i] = { x: foot.at.x, z: foot.at.z, down: !foot.lifted };
      });
    });
    expect(beast.isWalking()).toBe(false);
    expect(steps.length).toBeGreaterThan(16);
    expect(worst).toBeLessThan(1e-6);
  });

  it("never jerks a paw, however its walks start and stop", () => {
    const { beast } = beastOn(bumpy, { kind });
    beast.put(0, 0, 0, true);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let worst = 0;
    const last = beast.feet.map((foot) => foot.at.clone());
    for (let walk = 0; walk < 60; walk++) {
      beast.walkTo(random() * 14 - 7, random() * 14 - 7, random() * 6);
      run(beast, random() < 0.5 ? 1 + random() * 3 : 9 + random() * 4, () => {
        beast.feet.forEach((foot, i) => {
          const before = last[i];
          if (!before) return;
          worst = Math.max(worst, before.distanceTo(foot.at));
          before.copy(foot.at);
        });
      });
    }
    expect(worst).toBeLessThan(0.16);
  });

  it("ends up on the square it was sent to, facing the right way", () => {
    const { beast, group } = beastOn(bumpy, { kind });
    beast.put(1, 3, Math.PI / 2, true);
    beast.walkTo(-5, -3, -Math.PI / 2);
    run(beast, 16);
    expect(beast.isWalking()).toBe(false);
    expect(Math.hypot(group.position.x + 5, group.position.z + 3)).toBeLessThan(0.15);
    expect(Math.cos(group.rotation.y + Math.PI / 2)).toBeGreaterThan(0.99);
  });

  it.each([0, 1])("keeps every paw on its footprint, crouched by %i", (crouch) => {
    const { beast, bones, group } = beastOn(() => 0, { crouch, kind });
    beast.put(0, 0, 0, false);
    beast.walkTo(5, 3, 0);
    const toes = ["toes_L", "fingers_L", "toes_R", "fingers_R"].map((name) => bones.get(name));
    const at = new THREE.Vector3();
    let worst = 0;
    run(beast, 14, () => {
      if (!beast.isWalking()) return;
      group.updateMatrixWorld(true);
      beast.feet.forEach((foot, i) => {
        toes[i]?.getWorldPosition(at);
        worst = Math.max(worst, Math.hypot(at.x - foot.at.x, at.z - foot.at.z));
      });
    });
    expect(worst).toBeLessThan(0.02);
  });

  it("sits with its tail on the ground, not under it", () => {
    const { beast, bones, group } = beastOn(() => 0, { kind });
    beast.put(0, 0, 0.4, true);
    run(beast, 4);
    group.updateMatrixWorld(true);
    const at = new THREE.Vector3();
    for (let i = 2; i <= 6; i++) {
      bones.get(`tail${String(i)}`)?.getWorldPosition(at);
      expect(at.y).toBeGreaterThan(0);
    }
    expect(at.y).toBeLessThan(0.12);
  });
});

describe("a biting animal", () => {
  const biting = (whip: number) => {
    const { beast, bones } = beastOn(() => 0);
    beast.put(0, 0, 0, false);
    beast.rise();
    run(beast, 1);
    beast.toWorld(1.2, 0.8, 0, beast.act.aim);
    beast.act.reach = 0.85;
    beast.act.whip = whip;
    run(beast, DT);
    const turn = new THREE.Quaternion();
    for (let bone = bones.get("head"); bone; bone = bones.get(bone.parent?.name ?? ""))
      turn.premultiply(bone.quaternion);
    return turn;
  };

  it("whips its head as the act asks", () => {
    expect(biting(0).angleTo(biting(0.42))).toBeGreaterThan(0.3);
  });

  it("stops roaring once a fight begins", () => {
    const { beast } = beastOn(() => 0);
    beast.put(0, 0, 0, false);
    beast.roar();
    run(beast, 1);
    beast.rise();
    expect(beast.isBusy()).toBe(false);
  });

  it("goes limp without a jolt", () => {
    const { beast, bones } = beastOn(() => 0, { kind: "mongoose" });
    beast.put(0, 0, 0, true);
    run(beast, 1);
    const spine = bones.get("spine2")?.quaternion;
    const before = spine?.clone();
    beast.drop();
    let jolt = 0;
    for (let i = 0; i < 12; i++) {
      beast.limp.update(DT, 1);
      beast.update(DT);
      if (!spine || !before) break;
      jolt = Math.max(jolt, before.angleTo(spine));
      before.copy(spine);
    }
    expect(jolt).toBeGreaterThan(0);
    expect(jolt).toBeLessThan(0.3);
  });
});
