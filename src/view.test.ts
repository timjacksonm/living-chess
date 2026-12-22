import * as THREE from "three/webgpu";
import { describe, expect, it, vi } from "vitest";
import type { BoardView } from "./render/contracts.ts";
import { createView } from "./view.ts";

const canvas = () =>
  Object.assign(new EventTarget(), {
    style: {},
    clientHeight: 800,
    getRootNode: () => new EventTarget(),
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
    ownerDocument: new EventTarget(),
  }) as unknown as HTMLCanvasElement;
const board = {
  toSun: new THREE.Vector3(-0.52, 0.8, -0.38),
  hull: [new THREE.BoxGeometry(18, 2, 18, 30, 4, 30).translate(0, -1, 0)],
} as unknown as BoardView;

function seated(aspect: number) {
  const camera = new THREE.PerspectiveCamera(32, aspect, 0.5, 120);
  const surface = canvas();
  const view = createView(camera, surface, board);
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
  return { camera, view, run, corner, surface };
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

  it("stays where it was told to look when the window finds its size", () => {
    const { camera, view, run } = seated(1);
    const cam = new THREE.Vector3(0, 18.4, 29);
    view.look(cam, new THREE.Vector3(0, -1.7, 0.7));
    camera.aspect = 1.6;
    camera.updateProjectionMatrix();
    view.refit();
    run(3);
    expect(camera.position.distanceTo(cam)).toBeLessThan(0.5);
  });

  it.each([1, -1] as const)(
    "crosses from king %i the same way, however long it waited",
    (facing) => {
      const [soon, ...later] = [0.5, 4, 9, 14, 19, 24, 29, 34, 39].map((idle) => {
        const { camera, view, run } = seated(1.6);
        view.sit("title", facing, true);
        run(idle);
        view.sit("title", facing === 1 ? -1 : 1);
        run(1.2);
        return camera.position;
      });
      for (const spot of later) expect(soon!.distanceTo(spot)).toBeLessThan(1.5);
    },
  );

  it.each([1, -1] as const)("lands on king %i's seat, wherever it came from", (facing) => {
    const goal = seated(1.6);
    goal.view.sit("title", facing, true);
    for (const idle of [0.5, 4, 9, 14, 19, 24, 29, 34]) {
      const { camera, view, run } = seated(1.6);
      view.sit("title", facing === 1 ? -1 : 1, true);
      run(idle);
      view.sit("title", facing);
      run(2.5);
      expect(camera.position.distanceTo(goal.camera.position)).toBeLessThan(0.1);
    }
    for (const turn of [-2, -1, -0.4, 0.4, 1, 2]) {
      const { camera, view, run } = seated(1.6);
      const from = new THREE.Vector3(19.4 * Math.sin(turn), 15.4, 19.4 * Math.cos(turn));
      view.look(from, new THREE.Vector3(0, 0, 1.2));
      view.sit("title", facing);
      run(2.5);
      expect(camera.position.distanceTo(goal.camera.position)).toBeLessThan(0.1);
    }
  });

  it("never flips over when it leaves from straight above", () => {
    const { camera, view } = seated(1.6);
    view.look(new THREE.Vector3(0, 30, -0.03), new THREE.Vector3());
    view.sit("chair", 1);
    const before = camera.quaternion.clone();
    let most = 0;
    for (let i = 0; i < 180; i++) {
      view.update(1 / 60);
      most = Math.max(most, before.angleTo(camera.quaternion));
      before.copy(camera.quaternion);
    }
    expect(most).toBeLessThan(0.2);
  });

  const farewell = (blocked: (from: THREE.Vector3) => boolean, fallen = false) => ({
    king: { x: 1, z: -7 },
    winner: { x: 3, z: -7 },
    fallen,
    veiled: (from: THREE.Vector3) => (blocked(from) ? 1 : 0),
  });

  it("drifts at checkmate to where the fallen king can be seen", () => {
    const { camera, view, run } = seated(1.6);
    const behind = (from: THREE.Vector3) => from.z > -6 && from.x > -4;
    view.mourn(farewell(behind));
    const quickest = run(14);
    expect(behind(camera.position)).toBe(false);
    expect(camera.position.distanceTo(new THREE.Vector3(1, 0, -7))).toBeLessThan(11);
    expect(quickest).toBeLessThan(0.12);
  });

  it("keeps its pace when it aims again at the fallen king", () => {
    const { camera, view, run } = seated(1.6);
    view.mourn(farewell(() => false));
    run(3);
    const before = camera.position.clone();
    view.update(1 / 60);
    const pace = camera.position.distanceTo(before);
    view.mourn(farewell((from) => from.x > 0, true));
    before.copy(camera.position);
    view.update(1 / 60);
    expect(camera.position.distanceTo(before) / pace).toBeGreaterThan(0.8);
    expect(camera.position.distanceTo(before) / pace).toBeLessThan(1.25);
  });

  it.each([0.46, 0.75, 1.6])("keeps the king and the winner in a %f window", (aspect) => {
    for (const [x, z] of [
      [2, 0],
      [-2, 0],
      [0, 2],
      [2, 2],
      [-2, 2],
    ] as const) {
      const { camera, view, run } = seated(aspect);
      const { king, ...rest } = farewell(() => false);
      const winner = { x: king.x + x, z: king.z + z };
      view.mourn({ ...rest, king, winner });
      run(20);
      camera.updateMatrixWorld();
      for (const spot of [king, winner])
        expect(Math.abs(new THREE.Vector3(spot.x, 0.5, spot.z).project(camera).x)).toBeLessThan(
          0.95,
        );
    }
  });

  it("goes on when the window changes", () => {
    const { camera, view, run } = seated(1);
    view.mourn(farewell(() => false));
    run(3);
    camera.aspect = 0.6;
    camera.updateProjectionMatrix();
    view.refit();
    view.mourn(farewell(() => false, true));
    run(20);
    expect(camera.position.distanceTo(new THREE.Vector3(1, 0, -7))).toBeLessThan(17);
  });

  it("never pulls on a camera the player is holding", () => {
    const { camera, view, run, surface } = seated(1.6);
    const press = Object.assign(new Event("pointerdown"), {
      pointerId: 1,
      pointerType: "mouse",
      button: 0,
      clientX: 10,
      clientY: 10,
      pageX: 10,
      pageY: 10,
    });
    surface.dispatchEvent(press);
    const before = camera.position.clone();
    view.mourn(farewell(() => false));
    run(3);
    expect(camera.position.distanceTo(before)).toBeLessThan(0.01);
  });

  it("leaves the camera to a player who has taken it", () => {
    const { camera, view, run } = seated(1.6);
    const before = camera.position.clone();
    view.mourn(farewell(() => false, true));
    run(3);
    expect(camera.position.distanceTo(before)).toBeLessThan(0.01);
  });
});
