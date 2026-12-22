import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ease } from "./animals/blend.ts";
import type { BoardView } from "./render/contracts.ts";
import { createHull } from "./render/hull.ts";

const MIDDLE = [0, -2.4, 0] as const;
const HOME = new THREE.Vector3(0, -1.7, 0.7);
const CLEARANCE = 0.75;
const GLIDE = 2.4;
const DRIFT = 7.5;
const GRAVE = { radius: 9.5, phi: 1.12 };
const FARTHEST = 48;
const WIDE = 1.5;
const NARROWEST = 90;

export type Seat = "title" | "chair" | "low" | "side" | "above";
export const SEATS = ["chair", "low", "side", "above"] as const satisfies readonly Seat[];
const PLACES: Record<
  Seat,
  { cam: readonly [number, number, number]; at: readonly [number, number, number] }
> = {
  title: { cam: [8.6, 3.3, 12.4], at: [-1.9, 0.5, 2.6] },
  chair: { cam: [0, 15.4, 19.4], at: [0, 0, 1.2] },
  low: { cam: [3.6, 3.4, 13.6], at: [0.4, 0.5, 0] },
  side: { cam: [19, 9.5, 2.4], at: [0, 0, 0] },
  above: { cam: [0, 34, 1.4], at: [0, 0, 0] },
};

export interface View {
  look: (cam: THREE.Vector3, at: THREE.Vector3) => void;
  sit: (seat: Seat, facing: 1 | -1, now?: boolean) => void;
  mourn: (x: number, z: number) => void;
  isMourning: () => boolean;
  refit: () => void;
  update: (dt: number) => void;
}

export function createView(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  board: BoardView,
): View {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.zoomToCursor = true;
  controls.minDistance = 2.2;
  controls.maxDistance = FARTHEST;
  controls.maxPolarAngle = Math.PI * 0.7;
  const hull = createHull(
    board.hull.map((shape) => {
      const position = shape.getAttribute("position");
      const cloud = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++)
        cloud.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
      return cloud;
    }),
    MIDDLE,
  );
  const low = new THREE.Vector3(-9, -6, -9);
  const high = new THREE.Vector3(9, 2.2, 9);
  const from = new THREE.Spherical();
  const to = new THREE.Spherical();
  const orbit = new THREE.Spherical();
  const fromAt = new THREE.Vector3();
  const toAt = new THREE.Vector3();
  const offset = new THREE.Vector3();
  let gliding = 1;
  let glide = GLIDE;
  let mourning = false;
  let limit = FARTHEST;
  let fitted = 1;
  let place: { seat: Seat; facing: 1 | -1 } = { seat: "title", facing: 1 };
  const fit = () => Math.max(1, WIDE / camera.aspect);
  controls.addEventListener("start", () => {
    gliding = 1;
    mourning = false;
    controls.autoRotate = false;
  });
  controls.autoRotateSpeed = -0.12;

  const look = (cam: THREE.Vector3, at: THREE.Vector3) => {
    gliding = 1;
    mourning = false;
    camera.position.copy(cam);
    controls.target.copy(at);
    controls.update();
  };

  const depart = (seconds: number) => {
    fromAt.copy(controls.target);
    from.setFromVector3(camera.position.clone().sub(fromAt));
    const turn = to.theta - from.theta;
    to.theta = from.theta + Math.atan2(Math.sin(turn), Math.cos(turn));
    glide = seconds;
    gliding = 0;
    mourning = seconds === DRIFT;
  };

  const sit: View["sit"] = (seat, facing, now = false) => {
    const { cam, at } = PLACES[seat];
    place = { seat, facing };
    fitted = fit();
    toAt.set(at[0] * facing, at[1], at[2] * facing);
    offset.set(cam[0] * facing, cam[1], cam[2] * facing);
    controls.autoRotate = seat === "title";
    const back = seat === "title" ? 1 : fitted;
    limit = Math.min(NARROWEST, FARTHEST * back);
    controls.maxDistance = Math.max(limit, camera.position.distanceTo(controls.target));
    offset.sub(toAt).multiplyScalar(back).clampLength(0, NARROWEST).add(toAt);
    if (now) {
      look(offset.clone(), toAt.clone());
      return;
    }
    to.setFromVector3(offset.sub(toAt));
    depart(GLIDE);
  };

  return {
    look,
    sit,
    refit: () => {
      if (place.seat !== "title" && Math.abs(fit() - fitted) > 0.01) sit(place.seat, place.facing);
    },
    mourn: (x, z) => {
      toAt.set(x, 0.6, z);
      to.setFromVector3(offset.copy(camera.position).sub(toAt));
      to.radius = Math.min(to.radius, GRAVE.radius);
      to.phi = GRAVE.phi;
      depart(DRIFT);
    },
    isMourning: () => mourning,
    update: (dt) => {
      if (gliding < 1) {
        gliding = Math.min(1, gliding + dt / glide);
        const t = ease(gliding);
        orbit.set(
          THREE.MathUtils.lerp(from.radius, to.radius, t),
          THREE.MathUtils.lerp(from.phi, to.phi, t),
          THREE.MathUtils.lerp(from.theta, to.theta, t),
        );
        controls.target.lerpVectors(fromAt, toAt, t);
        camera.position.setFromSpherical(orbit).add(controls.target);
      } else {
        controls.maxDistance = limit;
      }
      controls.update(dt);
      const far = camera.position.distanceTo(controls.target);
      controls.target.lerp(HOME, THREE.MathUtils.smoothstep(far, 20, 34) * 0.08);
      controls.target.clamp(low, high);
      if (hull.keepOut(camera.position, CLEARANCE)) camera.lookAt(controls.target);
    },
  };
}
