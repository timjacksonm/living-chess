import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import type { Animal } from "./animal.ts";
import { type Lion, createLion } from "./lion.ts";

const DT = 1 / 60;

interface Node {
  name: string;
  translation?: [number, number, number];
  children?: number[];
}

function skeleton(): Map<string, THREE.Bone> {
  const file = readFileSync(new URL("../../public/assets/jungle/pride_lion.glb", import.meta.url));
  const { nodes } = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))) as {
    nodes: Node[];
  };
  const bones = new Map<string, THREE.Bone>();
  const grow = (index: number, parent: THREE.Bone | null) => {
    const node = nodes[index];
    if (!node) return;
    const bone = new THREE.Bone();
    bone.name = node.name;
    bone.position.set(...(node.translation ?? [0, 0, 0]));
    parent?.add(bone);
    bones.set(node.name, bone);
    for (const child of node.children ?? []) grow(child, bone);
  };
  grow(
    nodes.findIndex((node) => node.name === "hips"),
    null,
  );
  return bones;
}

function lionOn(heightAt: (x: number, z: number) => number, crouch = 0) {
  const group = new THREE.Group();
  const bones = skeleton();
  const hips = bones.get("hips");
  if (hips) group.add(hips);
  const steps: number[] = [];
  const lion = createLion(
    { group, bones, wind: new THREE.Vector3() } as unknown as Animal,
    { heightAt, step: (x) => steps.push(x) },
    { crouch, headDrop: crouch * 0.3, phase: 0.2 },
  );
  return { lion, bones, group, steps };
}

function run(lion: Lion, seconds: number, each: () => void = () => undefined) {
  for (let i = 0; i < seconds / DT; i++) {
    lion.update(DT);
    each();
  }
}

const bumpy = (x: number, z: number) => 0.05 * Math.sin(x * 1.7) * Math.cos(z * 1.3);

describe("the lion", () => {
  it("never slides a paw that is on the ground, from sitting to walking to sitting", () => {
    const { lion, steps } = lionOn(bumpy);
    lion.put(-3, 1, 0, true);
    lion.walkTo(3, 3, Math.PI / 2);
    const last = lion.feet.map((foot) => ({ x: foot.at.x, z: foot.at.z, down: !foot.lifted }));
    let worst = 0;
    run(lion, 14, () => {
      lion.feet.forEach((foot, i) => {
        const before = last[i];
        if (before?.down && !foot.lifted)
          worst = Math.max(worst, Math.hypot(foot.at.x - before.x, foot.at.z - before.z));
        last[i] = { x: foot.at.x, z: foot.at.z, down: !foot.lifted };
      });
    });
    expect(lion.isWalking()).toBe(false);
    expect(steps.length).toBeGreaterThan(16);
    expect(worst).toBeLessThan(1e-6);
  });

  it("never jerks a paw, however its walks start and stop", () => {
    const { lion } = lionOn(bumpy);
    lion.put(0, 0, 0, true);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let worst = 0;
    const last = lion.feet.map((foot) => foot.at.clone());
    for (let walk = 0; walk < 60; walk++) {
      lion.walkTo(random() * 14 - 7, random() * 14 - 7, random() * 6);
      run(lion, random() < 0.5 ? 1 + random() * 3 : 9 + random() * 4, () => {
        lion.feet.forEach((foot, i) => {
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
    const { lion, group } = lionOn(bumpy);
    lion.put(1, 3, Math.PI / 2, true);
    lion.walkTo(-5, -3, -Math.PI / 2);
    run(lion, 16);
    expect(lion.isWalking()).toBe(false);
    expect(Math.hypot(group.position.x + 5, group.position.z + 3)).toBeLessThan(0.15);
    expect(Math.cos(group.rotation.y + Math.PI / 2)).toBeGreaterThan(0.99);
  });

  it.each([0, 1])("keeps every paw on its footprint, crouched by %i", (crouch) => {
    const { lion, bones, group } = lionOn(() => 0, crouch);
    lion.put(0, 0, 0, false);
    lion.walkTo(5, 3, 0);
    const toes = ["toes_L", "fingers_L", "toes_R", "fingers_R"].map((name) => bones.get(name));
    const at = new THREE.Vector3();
    let worst = 0;
    run(lion, 14, () => {
      group.updateMatrixWorld(true);
      lion.feet.forEach((foot, i) => {
        toes[i]?.getWorldPosition(at);
        worst = Math.max(worst, Math.hypot(at.x - foot.at.x, at.z - foot.at.z));
      });
    });
    expect(worst).toBeLessThan(0.02);
  });

  it("sits with its tail on the ground, not under it", () => {
    const { lion, bones, group } = lionOn(() => 0);
    lion.put(0, 0, 0.4, true);
    run(lion, 4);
    group.updateMatrixWorld(true);
    const at = new THREE.Vector3();
    for (let i = 2; i <= 6; i++) {
      bones.get(`tail${String(i)}`)?.getWorldPosition(at);
      expect(at.y).toBeGreaterThan(0);
    }
    expect(at.y).toBeLessThan(0.12);
  });
});
