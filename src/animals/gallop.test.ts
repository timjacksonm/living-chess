import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { turnBetween } from "./blend.ts";
import { FORE, HIND, curve } from "./gallop.ts";
import { SPECIES, beastOn, run } from "./testing.ts";

describe("a curve", () => {
  it("passes through its knots and never leaps", () => {
    const hill = curve([0, 0], [0.3, 1], [0.7, 0.4], [1, 0]);
    expect([0, 0.3, 0.7, 1].map(hill).map((value) => Number(value.toFixed(6)))).toEqual([
      0, 1, 0.4, 0,
    ]);
    for (let t = 0; t < 1; t += 0.01) expect(Math.abs(hill(t + 0.01) - hill(t))).toBeLessThan(0.07);
  });

  it("leaves and meets the ground at rest", () => {
    for (const { rise, fold, reach } of [HIND, FORE])
      for (const part of [rise, fold, reach]) expect([part(0), part(1)]).toEqual([0, 0]);
  });
});

describe("a gallop", () => {
  const gallop = (kind: "lion" | "lioness") => {
    const { beast, bones, group } = beastOn(() => 0, { kind });
    const { gait, size, scale } = SPECIES[kind];
    beast.put(0, 0, 0, false);
    beast.walkTo(400, 0, 0, gait.dash);
    run(beast, 3);
    const joint = (name: string) => bones.get(name)!.getWorldPosition(new THREE.Vector3());
    const falls: string[] = [];
    let straightest = Math.PI;
    let trailing = 0;
    let flight = 0;
    const down = beast.feet.map(({ lifted }) => !lifted);
    const names = ["hindL", "foreL", "hindR", "foreR"];
    run(beast, 2, () => {
      group.updateMatrixWorld(true);
      beast.feet.forEach(({ lifted }, i) => {
        if (!lifted && !down[i]) falls.push(names[i]!);
        down[i] = !lifted;
      });
      if (beast.feet.every(({ lifted }) => lifted)) flight += 1;
      const [shoulder, elbow, wrist, tip] = ["humerus_L", "forearm_L", "hand_L", "fingers_L"].map(
        joint,
      );
      const arm = elbow!.clone().sub(shoulder!);
      const forearm = wrist!.clone().sub(elbow!);
      const paw = tip!.clone().sub(wrist!);
      if (tip!.x - shoulder!.x > 0.5 * size * scale && beast.feet[1]!.lifted)
        straightest = Math.min(straightest, arm.angleTo(forearm) + forearm.angleTo(paw));
      const toes = joint("toes_L");
      const hip = joint("femur_L");
      if (hip.x - toes.x > 0.5 * size * scale)
        trailing = Math.max(trailing, toes.y / (size * scale));
    });
    return { falls, straightest, trailing, flight };
  };

  it.each(["lion", "lioness"] as const)(
    "of a %s falls hind, hind, fore, fore and stretches out",
    (kind) => {
      const { falls, straightest, trailing, flight } = gallop(kind);
      const start = falls.indexOf("hindR");
      expect(falls.slice(start, start + 8)).toEqual([
        ...["hindR", "hindL", "foreL", "foreR"],
        ...["hindR", "hindL", "foreL", "foreR"],
      ]);
      expect(straightest).toBeLessThan(0.75);
      expect(trailing).toBeGreaterThan(0.25);
      if (kind === "lioness") expect(flight).toBeGreaterThan(12);
    },
  );
});

describe("a running animal", () => {
  const FINE = 1 / 240;
  const BROKEN = 0.28;

  it.each(["lioness", "lion", "okapi", "mandrill", "mongoose"] as const)(
    "of the kind %s never flips a foot, not even when it stops short",
    (kind) => {
      const { beast, bones, group } = beastOn(() => 0, { kind });
      const names = ["hand_L", "hand_R", "foot_L", "foot_R"];
      const before = names.map(() => new THREE.Quaternion());
      const now = new THREE.Quaternion();
      let flip = 0;
      const watch = (seconds: number) => {
        for (let t = 0; t < seconds; t += FINE) {
          beast.update(FINE);
          group.updateMatrixWorld(true);
          names.forEach((name, i) => {
            bones.get(name)!.getWorldQuaternion(now);
            flip = Math.max(flip, now.angleTo(before[i]!));
            before[i]!.copy(now);
          });
        }
      };
      beast.put(0, 0, 0, false);
      beast.walkTo(400, 0, 0, SPECIES[kind].gait.dash);
      watch(1);
      flip = 0;
      watch(3);
      const { x, z } = beast.spot(new THREE.Vector3());
      beast.drive(x, z, 0);
      watch(1);
      expect(flip).toBeLessThan(BROKEN);
    },
  );
});

describe("a travelling animal", () => {
  it.each(["lioness", "okapi", "meerkat"] as const)(
    "of the kind %s looks where it goes and looks around again once it is there",
    (kind) => {
      const { beast, bones, group } = beastOn(() => 0, { kind });
      const nose = () => {
        group.updateMatrixWorld(true);
        const ahead = new THREE.Vector3(1, 0, 0).applyQuaternion(
          bones.get("head")!.getWorldQuaternion(new THREE.Quaternion()),
        );
        return Math.abs(turnBetween(0, Math.atan2(-ahead.z, ahead.x)));
      };
      beast.put(0, 0, 0, false);
      beast.watch(new THREE.Vector3(6, 0.5, 30));
      run(beast, 1.5);
      expect(nose()).toBeGreaterThan(0.5);
      beast.walkTo(12, 0, 0, 1);
      run(beast, 2);
      run(beast, 1, () => {
        expect(nose()).toBeLessThan(0.2);
      });
      run(beast, 30);
      expect(beast.isWalking()).toBe(false);
      expect(nose()).toBeGreaterThan(0.5);
    },
  );
});

describe("a cat wading through a channel", () => {
  it.each(["lion", "lioness"] as const)(
    "of the kind %s dips its shoulders and keeps its knees low",
    (kind) => {
      const channel = (x: number) => (Math.abs(x - 2 * Math.round(x / 2)) < 0.2 ? -0.28 : 0.1);
      const { beast, bones, group } = beastOn(channel, { kind });
      const unit = beast.species.size * beast.species.scale;
      const height = (name: string) => bones.get(name)!.getWorldPosition(new THREE.Vector3()).y;
      beast.put(0, 1, 0, false);
      beast.walkTo(60, 1, 0, 1);
      run(beast, 2);
      let highest = -Infinity;
      let dip = 0;
      run(beast, 8, () => {
        group.updateMatrixWorld(true);
        const hip = height("femur_L");
        if (!beast.feet[0]!.lifted) highest = Math.max(highest, (height("tibia_L") - hip) / unit);
        dip = Math.max(dip, (hip - height("humerus_L")) / unit);
      });
      expect(highest).toBeLessThan(-0.05);
      expect(dip).toBeGreaterThan(0.15);
    },
  );
});
