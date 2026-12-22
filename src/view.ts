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
const KINGS_FILE = 1;
const SWAY = { speed: 0.15, pace: 0.16 };
const LIFT = 0.3;
const OVERHEAD = 0.05;
const HALFWAY = 2.8;

export type Seat = "title" | "chair" | "low" | "side" | "above";
export const SEATS = ["chair", "low", "side", "above"] as const satisfies readonly Seat[];
const PLACES: Record<
  Seat,
  { cam: readonly [number, number, number]; at: readonly [number, number, number] }
> = {
  title: { cam: [-1.6, 1.5, 2.2], at: [2.4, 1.1, 7] },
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
  let swung = 0;
  let limit = FARTHEST;
  let fitted = 1;
  let place: { seat: Seat; facing: 1 | -1 } | null = null;
  const fit = () => Math.max(1, WIDE / camera.aspect);
  controls.addEventListener("start", () => {
    gliding = 1;
    mourning = false;
    controls.autoRotate = false;
  });

  const jump = (cam: THREE.Vector3, at: THREE.Vector3) => {
    gliding = 1;
    mourning = false;
    camera.position.copy(cam);
    controls.target.copy(at);
    controls.update();
  };

  const depart = (seconds: number, side = 0) => {
    fromAt.copy(controls.target);
    from.setFromVector3(camera.position.clone().sub(fromAt));
    const turn = to.theta - from.theta;
    const short = Math.atan2(Math.sin(turn), Math.cos(turn));
    const around = side * short < 0 && Math.abs(short) > HALFWAY ? side * 2 * Math.PI : 0;
    to.theta = from.theta + short + around;
    glide = seconds;
    gliding = 0;
    mourning = seconds === DRIFT;
  };

  const sit: View["sit"] = (seat, facing, now = false) => {
    const { cam, at } = PLACES[seat];
    place = { seat, facing };
    fitted = fit();
    const titled = seat === "title";
    const aside = titled ? KINGS_FILE * (1 - facing) : 0;
    toAt.set(at[0] * facing + aside, at[1], at[2] * facing);
    offset.set(cam[0] * facing + aside, cam[1], cam[2] * facing);
    const roomy = THREE.MathUtils.clamp((camera.aspect - 0.5) / 0.6, 0, 1);
    if (titled) toAt.x = THREE.MathUtils.lerp(KINGS_FILE, toAt.x, roomy);
    controls.autoRotate = titled;
    const back = titled ? 1 : fitted;
    limit = Math.min(NARROWEST, FARTHEST * back);
    controls.maxDistance = Math.max(limit, camera.position.distanceTo(controls.target));
    offset.sub(toAt).multiplyScalar(back).clampLength(0, NARROWEST).add(toAt);
    if (now) {
      jump(offset.clone(), toAt.clone());
      return;
    }
    to.setFromVector3(offset.sub(toAt));
    depart(GLIDE, titled ? facing : 0);
  };

  return {
    look: (cam, at) => {
      place = null;
      jump(cam, at);
    },
    sit,
    refit: () => {
      if (place && Math.abs(fit() - fitted) > 0.01) sit(place.seat, place.facing);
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
        const steep = THREE.MathUtils.lerp(from.phi, to.phi, t);
        const rise = Math.sin(t * Math.PI) * LIFT * Math.abs(Math.sin((to.theta - from.theta) / 2));
        orbit.set(
          THREE.MathUtils.lerp(from.radius, to.radius, t),
          Math.max(Math.min(steep, OVERHEAD), steep - rise),
          THREE.MathUtils.lerp(from.theta, to.theta, t),
        );
        controls.target.lerpVectors(fromAt, toAt, t);
        camera.position.setFromSpherical(orbit).add(controls.target);
      } else {
        controls.maxDistance = limit;
      }
      swung = gliding < 1 ? 0 : swung + dt * SWAY.pace;
      controls.autoRotateSpeed = SWAY.speed * Math.cos(swung);
      controls.update(dt);
      const far = camera.position.distanceTo(controls.target);
      controls.target.lerp(HOME, THREE.MathUtils.smoothstep(far, 20, 34) * 0.08);
      controls.target.clamp(low, high);
      if (hull.keepOut(camera.position, CLEARANCE)) camera.lookAt(controls.target);
    },
  };
}
