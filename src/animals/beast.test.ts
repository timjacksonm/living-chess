import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { VOICES } from "../sound/noises.ts";
import { turnBetween } from "./blend.ts";
import { DT, KINDS, type Kind, SPECIES, beastOn, bumpy, run } from "./testing.ts";

describe.each(Object.keys(KINDS) as Kind[])("the %s", (kind) => {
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
    expect(worst).toBeLessThan(0.13);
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

  it("faces the right way however fast it came", () => {
    for (const far of [4, 14])
      for (const heading of [0.8, Math.PI / 2, 3]) {
        const { beast, group } = beastOn(() => 0, { kind });
        beast.put(-far / 2, 0, 0, false);
        beast.walkTo(far / 2, 0, heading, SPECIES[kind].gait.dash);
        run(beast, 10);
        expect(beast.isWalking()).toBe(false);
        expect(Math.hypot(group.position.x - far / 2, group.position.z)).toBeLessThan(0.15);
        expect(Math.cos(group.rotation.y - heading)).toBeGreaterThan(0.995);
      }
  });

  it("never circles its goal, however fast it comes", () => {
    const { beast } = beastOn(bumpy, { kind });
    const spot = new THREE.Vector3();
    for (let i = 0; i < 60; i++) {
      beast.put(0, 0, 0, true);
      beast.walkTo(9, 0, 0, 1 + (i % 4) * 0.6);
      run(beast, 0.6 + (i % 7) * 0.2);
      beast.spot(spot);
      const goal = { x: spot.x + (i % 5) * 0.22, z: spot.z + ((i % 3) - 1) * 0.16 };
      beast.walkTo(goal.x, goal.z, ((i % 11) - 5) * 0.25, 1.7);
      let turned = 0;
      let last = beast.animal.group.rotation.y;
      run(beast, 8, () => {
        turned += Math.abs(turnBetween(last, beast.animal.group.rotation.y));
        last = beast.animal.group.rotation.y;
      });
      beast.spot(spot);
      expect(beast.isWalking(), `walk ${String(i)}`).toBe(false);
      expect(Math.hypot(spot.x - goal.x, spot.z - goal.z)).toBeLessThan(0.06);
      if (i % 5 > 2) expect(turned, `walk ${String(i)}`).toBeLessThan(4.5);
    }
  });

  it("stands still when it is put down in the middle of a turn", () => {
    const { beast, group } = beastOn(() => 0, { kind });
    beast.put(0, 0, 0, false);
    beast.walkTo(0, 6, 0, 2);
    run(beast, 0.5);
    beast.put(0, 0, 0, false);
    run(beast, 2);
    expect(Math.abs(group.rotation.y)).toBeLessThan(0.001);
  });

  it.each([0, 1])("keeps every paw on its footprint, crouched by %i", (crouch) => {
    const { beast, bones, group } = beastOn(() => 0, { crouch, kind });
    beast.put(0, 0, 0, false);
    beast.walkTo(5, 3, 0);
    const toes = ["toes_L", "fingers_L", "toes_R", "fingers_R"].map((name) => bones.get(name));
    const at = new THREE.Vector3();
    let planted = 0;
    let swinging = 0;
    run(beast, 14, () => {
      if (!beast.isWalking()) return;
      group.updateMatrixWorld(true);
      beast.feet.forEach((foot, i) => {
        toes[i]?.getWorldPosition(at);
        const astray = Math.hypot(at.x - foot.at.x, at.z - foot.at.z);
        if (foot.lifted) swinging = Math.max(swinging, astray);
        else planted = Math.max(planted, astray);
      });
    });
    const { size, scale } = SPECIES[kind];
    expect(planted).toBeLessThan(0.0105 * Math.max(1, size * scale));
    expect(swinging).toBeLessThan(0.12);
  });

  it.each([1, 2.5])("carries its body smoothly at %d times its walking pace", (haste) => {
    for (const [x, z] of [
      [6, 0],
      [4, 4],
      [0, 5],
    ] as const) {
      const { beast, bones } = beastOn(bumpy, { kind });
      beast.put(0, 0, 0, false);
      beast.walkTo(x, z, 0, haste);
      const hips = bones.get("hips");
      let last = NaN;
      let worst = 0;
      run(beast, 14, () => {
        const high = (hips?.position.y ?? 0) + beast.animal.group.position.y;
        if (!Number.isNaN(last)) worst = Math.max(worst, Math.abs(high - last));
        last = high;
      });
      expect(worst).toBeLessThan(0.06 * SPECIES[kind].size);
    }
  });

  it("walks without marching", () => {
    const { beast, bones, group } = beastOn(() => 0, { kind });
    const { size, scale, style } = SPECIES[kind];
    beast.put(0, 0, 0, false);
    beast.walkTo(400, 0, 0);
    run(beast, 4);
    const highs: number[] = [];
    run(beast, 4, () => {
      highs.push((bones.get("hips")!.position.y + group.position.y / scale) / size);
    });
    const jolts = highs
      .slice(2)
      .map((high, i) => Math.abs(high - 2 * highs[i + 1]! + highs[i]!) / DT ** 2);
    expect(Math.max(...jolts)).toBeLessThan(style === "dart" ? 20 : 5);
  });

  it("stays on its feet while it turns at the end of a sideways step", () => {
    const { beast, bones } = beastOn(() => 0, { kind });
    beast.put(0, 0, 0, false);
    beast.update(1 / 60);
    const hips = bones.get("hips");
    const standing = hips?.position.y ?? 0;
    beast.walkTo(0, 2, 0);
    let lowest = standing;
    run(beast, 7, () => {
      if (beast.isWalking()) lowest = Math.min(lowest, hips?.position.y ?? 0);
    });
    expect(beast.isWalking()).toBe(false);
    expect(lowest / standing).toBeGreaterThan(0.82);
  });

  it("stands at full height when it is put down in the middle of a walk", () => {
    const { beast, bones } = beastOn(() => 0, { kind });
    const hips = bones.get("hips");
    beast.put(0, 0, 0, false);
    beast.update(1 / 60);
    const standing = hips?.position.y ?? 0;
    beast.walkTo(0, 2, 0);
    for (let i = 0; i < 90; i++) beast.update(1 / 60);
    beast.put(0, 0, 0, false);
    beast.update(1 / 60);
    expect(Math.abs((hips?.position.y ?? 0) / standing - 1)).toBeLessThan(0.02);
  });

  it("backs up a square without turning around", () => {
    const { beast, group } = beastOn(bumpy, { kind });
    beast.put(0, 0, 0, false);
    beast.walkTo(-2, 0, 0);
    let turned = 0;
    run(beast, 8, () => {
      turned = Math.max(turned, Math.abs(group.rotation.y));
    });
    expect(beast.isWalking()).toBe(false);
    expect(Math.hypot(group.position.x + 2, group.position.z)).toBeLessThan(0.15);
    expect(turned).toBeLessThan(0.3);
  });

  it.runIf(SPECIES[kind].rest)("sits with its tail on the ground, not under it", () => {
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

it.each([0, 1])("an elephant's trunk stays off the ground, crouched by %i", (crouch) => {
  const { beast, bones, group } = beastOn(bumpy, { kind: "elephant", crouch });
  beast.put(0, 0, 0, false);
  beast.walkTo(6, 0, 0, 1.6);
  const tip = new THREE.Vector3();
  let lowest = Infinity;
  run(beast, 9, () => {
    group.updateMatrixWorld(true);
    bones.get("trunk8")?.getWorldPosition(tip);
    lowest = Math.min(lowest, tip.y - bumpy(tip.x, tip.z));
  });
  expect(lowest).toBeGreaterThan(0);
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

  it("closes its mouth and cuts its voice when it is quietened", () => {
    const { beast, heard } = beastOn(() => 0, { kind: "lion" });
    beast.put(0, 0, 0, false);
    const roars = () => heard.filter(({ noise }) => noise === VOICES.cat.boast);
    beast.roar();
    run(beast, 0.3);
    beast.quieten();
    run(beast, 0.6);
    expect(beast.isBusy()).toBe(false);
    expect(roars()).toHaveLength(0);
    beast.roar();
    run(beast, 2);
    expect(roars()).toMatchObject([{ cut: false }]);
    beast.quieten();
    run(beast, 0.6);
    expect(beast.isBusy()).toBe(false);
    expect(roars()).toMatchObject([{ cut: true }]);
    beast.roar();
    run(beast, 5);
    expect(roars()).toMatchObject([{ cut: true }, { cut: false }]);
  });

  it("swallows its roar when it is sent home", () => {
    const { beast, heard } = beastOn(() => 0, { kind: "lion" });
    beast.put(0, 0, 0, false);
    const roars = () => heard.filter(({ noise }) => noise === VOICES.cat.boast).length;
    beast.roar();
    run(beast, 0.3);
    beast.release();
    run(beast, 3);
    expect(roars()).toBe(0);
    beast.roar();
    run(beast, 3);
    expect(roars()).toBe(1);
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
