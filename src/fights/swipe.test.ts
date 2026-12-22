import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { type Kind, DT, beastOn } from "../animals/testing.ts";
import { type Fore, guard, swipe } from "./swipe.ts";

const SECONDS = 0.86;
const STRAIGHT = 0.03;

describe("a swipe", () => {
  it.each(["lion", "lioness", "mandrill"] as Kind[])(
    "of the %s keeps the paw in line with the forearm",
    (kind) => {
      for (const name of ["foreL", "foreR"] as Fore[]) {
        const { beast } = beastOn(() => 0, { kind });
        const side = name === "foreL" ? "L" : "R";
        const unit = beast.species.size * beast.species.scale;
        const joints = ["forearm", "hand", "fingers"].map((bone) => `${bone}_${side}`);
        const [elbow, wrist, tip] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
        const bend = () => {
          [elbow, wrist, tip].forEach((at, i) => beast.at(joints[i]!, at));
          return tip.sub(wrist).angleTo(wrist.sub(elbow));
        };
        const arm = 0.75 * unit;
        const target = new THREE.Vector3(1.25 * unit, 0.8 * unit, 0);
        beast.put(0, 0, 0, false);
        beast.act.pitch = 0.4;
        beast.act.paws[name].weight = 1;
        for (let past = 0; past < 0.6; past += DT) {
          guard(beast, name, target, arm);
          beast.update(DT);
        }
        expect(bend()).toBeLessThan(STRAIGHT);
        for (let t = 0; t < 1; t += DT / SECONDS) {
          swipe(beast, name, t, target, arm);
          beast.update(DT);
          expect(bend()).toBeLessThan(STRAIGHT);
        }
      }
    },
  );
});
