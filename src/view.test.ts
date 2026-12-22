import * as THREE from "three/webgpu";
import { describe, expect, it, vi } from "vitest";
import type { BoardView } from "./render/contracts.ts";
import { createView } from "./view.ts";

const canvas = () =>
  Object.assign(new EventTarget(), {
    style: {},
    clientHeight: 800,
    getRootNode: () => new EventTarget(),
    ownerDocument: new EventTarget(),
  }) as unknown as HTMLCanvasElement;
const board = { hull: [new THREE.BoxGeometry(18, 4, 18)] } as unknown as BoardView;

function seated(aspect: number) {
  const camera = new THREE.PerspectiveCamera(32, aspect, 0.5, 120);
  const view = createView(camera, canvas(), board);
  const run = (seconds: number) => {
    let quickest = 0;
    const before = camera.position.clone();
    for (let past = 0; past < seconds; past += 1 / 60) {
      view.update(1 / 60);
      quickest = Math.max(quickest, camera.position.distanceTo(before));
      before.copy(camera.position);
    }
    return quickest;
  };
  view.sit("title", 1, true);
  view.sit("chair", 1);
  run(3);
  const corner = () => {
    camera.updateMatrixWorld();
    return Math.abs(new THREE.Vector3(8, 0, 8).project(camera).x);
  };
  return { camera, view, run, corner };
}

vi.stubGlobal("window", new EventTarget());

describe("the camera", () => {
  it.each([0.46, 0.75, 1.2, 1.54, 2.2])("shows the whole front row in a %f window", (aspect) => {
    expect(seated(aspect).corner()).toBeLessThan(1.02);
  });

  it("glides from a narrow window's seat to the title without a jump", () => {
    const { view, run } = seated(0.46);
    view.sit("title", 1);
    expect(run(3)).toBeLessThan(2);
  });

  it("finds its place again when the window turns, but leaves a wide one alone", () => {
    const { camera, view, run, corner } = seated(1.8);
    const before = camera.position.clone();
    camera.aspect = 1.6;
    camera.updateProjectionMatrix();
    view.refit();
    run(3);
    expect(camera.position.distanceTo(before)).toBeLessThan(0.01);
    camera.aspect = 0.5;
    camera.updateProjectionMatrix();
    view.refit();
    run(3);
    expect(corner()).toBeLessThan(1.02);
  });
});
