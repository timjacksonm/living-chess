import * as THREE from "three/webgpu";
import type { Beast } from "../animals/beast.ts";
import { between, ease, lerp } from "../animals/blend.ts";
import { UP } from "./duel.ts";

export type Fore = "foreL" | "foreR";

export const LANDS = 0.58;
const COCKED = 1.7;
const THROUGH = -1.15;
const LONGEST = 0.97;
const PASSING = COCKED / (COCKED - THROUGH);

const shoulder = new THREE.Vector3();
const ahead = new THREE.Vector3();
const aside = new THREE.Vector3();
const raised = new THREE.Vector3();
const goal = new THREE.Vector3();

const signOf = (name: Fore) => (name === "foreL" ? -1 : 1);

function face(beast: Beast, name: Fore, target: THREE.Vector3): number {
  beast.at(name === "foreL" ? "humerus_L" : "humerus_R", shoulder);
  ahead.subVectors(target, shoulder);
  const far = ahead.length();
  const steep = Math.asin(ahead.y / Math.max(far, 1e-4));
  ahead.setY(0).normalize();
  aside.set(-ahead.z, 0, ahead.x).multiplyScalar(signOf(name));
  return steep;
}

function guarded(arm: number, out: THREE.Vector3): THREE.Vector3 {
  return out
    .copy(shoulder)
    .addScaledVector(ahead, 0.36 * arm)
    .addScaledVector(aside, 0.08 * arm)
    .addScaledVector(UP, -0.42 * arm);
}

export function guard(beast: Beast, name: Fore, target: THREE.Vector3, arm: number, soon = 1) {
  const paw = beast.act.paws[name];
  face(beast, name, target);
  paw.at.lerp(guarded(arm, raised), soon);
  paw.normal.lerp(UP, soon).normalize();
  paw.curl = lerp(paw.curl, 0.75, soon);
  paw.lined = 1;
}

export function swipe(beast: Beast, name: Fore, t: number, target: THREE.Vector3, arm: number) {
  const paw = beast.act.paws[name];
  const steep = face(beast, name, target);
  const reach = Math.min(shoulder.distanceTo(target), LONGEST * arm);
  const wind = ease(between(0, 0.4, t));
  const go = between(0.38, 0.67, t) ** 1.28;
  const near = between(0, PASSING, go);
  const past = between(PASSING, 1, go);
  const angle = lerp(lerp(0.2, COCKED, wind), THROUGH, go);
  const lift = lerp(lerp(-0.2, 0.62, wind), steep, near) - 0.55 * past;
  const long = lerp(lerp(0.5, 0.74, wind) * arm, reach, near) * (1 - 0.3 * past);
  guarded(arm, raised);
  goal
    .copy(shoulder)
    .addScaledVector(ahead, Math.cos(angle) * Math.cos(lift) * long)
    .addScaledVector(aside, Math.sin(angle) * Math.cos(lift) * long)
    .addScaledVector(UP, Math.sin(lift) * long)
    .lerp(raised, ease(between(0.7, 1, t)));
  paw.at.lerp(goal, between(0, 0.3, t));
  const flat = between(0.1, 0.4, t) * (1 - between(0.66, 0.9, t));
  paw.normal
    .copy(UP)
    .lerp(aside, 0.8 * flat)
    .normalize();
  paw.curl = lerp(0.75, 0.05, near * (1 - between(0.7, 1, t)));
  paw.lined = 1;
}
