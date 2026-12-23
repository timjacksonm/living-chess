import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ease } from "./animals/blend.ts";
import { type Flight, planFlight } from "./flight.ts";
import type { Farewell } from "./match/farewell.ts";
import { CLEARING, keepClear } from "./render/clearing.ts";
import type { BoardView } from "./render/contracts.ts";
import { createHull } from "./render/hull.ts";

const MIDDLE = [0, -2.4, 0] as const;
const HOME = new THREE.Vector3(0, -1.7, 0.7);
const CLEARANCE = 0.75;
const GLIDE = 2.4;
const GRAVE = {
  nearest: 6,
  farthest: 9.5,
  widest: 1.6,
  phi: 1.12,
  between: 0.3,
  low: -0.3,
  pull: 0.5,
};
const CLIMBS = [0, 0.17, 0.34];
const TURNS = Array.from({ length: 31 }, (_, i) => (i - 15) * 0.2);
const FARTHEST = 37;
const WIDE = 1.5;
const NARROWEST = 90;
const SPARE = 1;
const NEARING = 0.995;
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
  chair: { cam: [0, 23, 15], at: [0, 0, 0.1] },
  low: { cam: [3.6, 3.4, 13.6], at: [0.4, 0.5, 0] },
  side: { cam: [19, 9.5, 2.4], at: [0, 0, 0] },
  above: { cam: [0, 34, 1.4], at: [0, 0, 0] },
};

export interface View {
  look: (cam: THREE.Vector3, at: THREE.Vector3) => void;
  sit: (seat: Seat, facing: 1 | -1, now?: boolean) => void;
  fly: (facing: 1 | -1, landed: () => void) => void;
  isFlying: () => boolean;
  skip: () => void;
  mourn: (farewell: Farewell) => void;
  isMourning: () => boolean;
  refit: () => void;
  update: (dt: number) => void;
}

export function createView(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  board: BoardView,
): View {
  const rig = camera.clone();
  const controls = new OrbitControls(rig, canvas);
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
  const soft = new THREE.Spherical();
  const softAt = new THREE.Vector3();
  const fromAt = new THREE.Vector3();
  const toAt = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const sunny = Math.atan2(board.toSun.x, board.toSun.z);
  let gliding = 1;
  let mourning = false;
  let swung = 0;
  let limit = FARTHEST;
  let fitted = 1;
  let place: { seat: Seat; facing: 1 | -1 } | null = null;
  const fit = () => Math.max(1, WIDE / camera.aspect);
  let flight: { plan: Flight; past: number; landed: () => void } | null = null;
  let held = false;
  let reached = 0;
  controls.addEventListener("end", () => {
    held = false;
  });
  controls.addEventListener("start", () => {
    held = true;
    gliding = 1;
    mourning = false;
    controls.autoRotate = false;
  });

  const film = () => {
    const far = rig.position.distanceTo(controls.target);
    camera.position.copy(rig.position);
    camera.quaternion.copy(rig.quaternion);
    if (keepClear(camera.position, controls.target)) {
      if (far < reached * NEARING) rig.position.copy(camera.position);
      if (hull.keepOut(camera.position, CLEARANCE)) camera.lookAt(controls.target);
    }
    reached = far;
  };

  const land = () => {
    const ended = flight;
    flight = null;
    controls.enabled = true;
    ended?.landed();
  };

  const jump = (cam: THREE.Vector3, at: THREE.Vector3) => {
    gliding = 1;
    mourning = false;
    rig.position.copy(cam);
    controls.target.copy(at);
    controls.update();
    film();
  };

  const depart = (side: number) => {
    fromAt.copy(controls.target);
    from.setFromVector3(rig.position.clone().sub(fromAt));
    const turn = to.theta - from.theta;
    const short = Math.atan2(Math.sin(turn), Math.cos(turn));
    const around = side * short < 0 && Math.abs(short) > HALFWAY ? side * 2 * Math.PI : 0;
    to.theta = from.theta + short + around;
    gliding = 0;
    mourning = false;
  };

  const choose = (seat: Seat, facing: 1 | -1) => {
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
    controls.maxDistance = Math.max(limit, rig.position.distanceTo(controls.target));
    offset.sub(toAt).multiplyScalar(back).clampLength(0, NARROWEST);
    const out = Math.hypot(offset.x, offset.z);
    const most = Math.min(out, CLEARING - SPARE);
    offset.y = Math.sqrt(offset.lengthSq() - most * most);
    offset.setX((offset.x / out) * most).setZ((offset.z / out) * most);
    offset.add(toAt);
  };

  const sit: View["sit"] = (seat, facing, now = false) => {
    land();
    choose(seat, facing);
    if (now) {
      jump(offset.clone(), toAt.clone());
      return;
    }
    to.setFromVector3(offset.sub(toAt));
    depart(seat === "title" ? facing : 0);
  };

  const refit = () => {
    if (place && !mourning && !flight && Math.abs(fit() - fitted) > 0.01)
      sit(place.seat, place.facing);
  };

  return {
    look: (cam, at) => {
      land();
      place = null;
      jump(cam, at);
    },
    sit,
    refit,
    fly: (facing, landed) => {
      land();
      const from = { cam: rig.position.clone(), at: controls.target.clone() };
      choose("chair", facing);
      const plan = planFlight(from, facing, { cam: offset.clone(), at: toAt.clone() });
      gliding = 1;
      mourning = false;
      controls.enabled = false;
      flight = { plan, past: 0, landed };
    },
    isFlying: () => !controls.enabled,
    skip: () => {
      if (!flight || !place) return;
      sit("chair", place.facing);
      controls.enabled = false;
    },
    mourn: ({ king, winner, fallen, veiled }) => {
      if (held || (fallen && !mourning)) return;
      if (!mourning) {
        fromAt.copy(controls.target);
        from.setFromVector3(offset.copy(rig.position).sub(fromAt));
        softAt.copy(fromAt);
        soft.copy(from);
      }
      land();
      gliding = 1;
      mourning = true;
      controls.autoRotate = false;
      toAt.set(king.x, GRAVE.low, king.z);
      toAt.lerp(offset.set(winner.x, GRAVE.low, winner.z), GRAVE.between);
      const radius =
        THREE.MathUtils.clamp(from.radius, GRAVE.nearest, GRAVE.farthest) *
        Math.min(fit(), GRAVE.widest);
      let least = Infinity;
      for (const climb of CLIMBS) {
        for (const turn of TURNS) {
          orbit.set(radius, GRAVE.phi - climb, from.theta + turn);
          const apart = Math.abs(
            (winner.x - king.x) * Math.cos(orbit.theta) -
              (winner.z - king.z) * Math.sin(orbit.theta),
          );
          const cost =
            veiled(offset.setFromSpherical(orbit).add(toAt)) * 3 +
            Math.abs(turn) * 0.35 +
            climb +
            apart * (fit() - 1) * 0.5 -
            Math.cos(orbit.theta - sunny) * 0.5;
          if (cost >= least) continue;
          least = cost;
          to.copy(orbit);
        }
      }
    },
    isMourning: () => mourning,
    update: (dt) => {
      if (rig.aspect !== camera.aspect) {
        rig.aspect = camera.aspect;
        rig.updateProjectionMatrix();
      }
      if (flight) {
        flight.past += dt;
        flight.plan.follow(flight.past, { cam: rig.position, at: controls.target });
        if (flight.past >= flight.plan.length) {
          land();
          refit();
        }
      } else if (mourning) {
        const share = 1 - Math.exp(-dt * GRAVE.pull);
        for (const key of ["radius", "phi", "theta"] as const) {
          soft[key] += (to[key] - soft[key]) * share;
          from[key] += (soft[key] - from[key]) * share;
        }
        fromAt.lerp(softAt.lerp(toAt, share), share);
        controls.target.copy(fromAt);
        rig.position.setFromSpherical(from).add(fromAt);
      } else if (gliding < 1) {
        gliding = Math.min(1, gliding + dt / GLIDE);
        if (gliding === 1) controls.enabled = true;
        const t = ease(gliding);
        const steep = THREE.MathUtils.lerp(from.phi, to.phi, t);
        const rise = Math.sin(t * Math.PI) * LIFT * Math.abs(Math.sin((to.theta - from.theta) / 2));
        orbit.set(
          THREE.MathUtils.lerp(from.radius, to.radius, t),
          Math.max(Math.min(steep, OVERHEAD), steep - rise),
          THREE.MathUtils.lerp(from.theta, to.theta, t),
        );
        controls.target.lerpVectors(fromAt, toAt, t);
        rig.position.setFromSpherical(orbit).add(controls.target);
      } else {
        controls.maxDistance = limit;
      }
      swung = flight || gliding < 1 ? 0 : swung + dt * SWAY.pace;
      controls.autoRotateSpeed = SWAY.speed * Math.cos(swung);
      controls.update(dt);
      const far = rig.position.distanceTo(controls.target);
      controls.target.lerp(HOME, THREE.MathUtils.smoothstep(far, 20, 34) * 0.08);
      controls.target.clamp(low, high);
      if (hull.keepOut(rig.position, CLEARANCE)) rig.lookAt(controls.target);
      film();
    },
  };
}
