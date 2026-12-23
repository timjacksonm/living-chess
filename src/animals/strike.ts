import * as THREE from "three/webgpu";
import { clamp } from "./blend.ts";
import { type Rig, bendLimb } from "./rig.ts";

const EASING = 0.12;
const ROLLING = 11;
const STRAIGHTENING = 15;
const CLOSE = 0.03;
const ELBOW = [-0.6, -0.9, 0.3] as const;
const ELBOW_ACROSS = [0.5, -0.75, 0.8] as const;

export interface Strike {
  readonly line: number;
  rest: () => void;
  ease: (goal: number, dt: number) => void;
  elbow: (loose: THREE.Vector3, across: number) => THREE.Vector3;
  wrist: (shoulder: THREE.Vector3, target: THREE.Vector3, elbow: THREE.Vector3) => THREE.Vector3;
  pose: (dorsal: THREE.Vector3, bent: number, dt: number) => void;
}

const quat = new THREE.Quaternion();
const now = new THREE.Vector3();
const goal = new THREE.Vector3();
const sideways = new THREE.Vector3();

function createShaft(span: THREE.Vector3, face: THREE.Vector3) {
  const rest = span.clone().normalize();
  const front = face.clone().addScaledVector(rest, -face.dot(rest)).normalize();
  const turn = new THREE.Quaternion();
  return {
    turn,
    frontOf: (other: THREE.Quaternion, out: THREE.Vector3) =>
      out.copy(front).applyQuaternion(other),
    follow: (along: THREE.Vector3, wanted: THREE.Vector3, most: number): number => {
      now.copy(rest).applyQuaternion(turn);
      turn.premultiply(quat.setFromUnitVectors(now, along)).normalize();
      now.copy(front).applyQuaternion(turn);
      goal.copy(wanted).addScaledVector(along, -wanted.dot(along));
      const sure = most * Math.min(1, goal.length());
      const off = Math.atan2(sideways.crossVectors(now, goal).dot(along), now.dot(goal));
      turn.premultiply(quat.setFromAxisAngle(along, clamp(off, -sure, sure)));
      return Math.abs(off);
    },
  };
}

export function createStrike(
  rig: Rig,
  side: "L" | "R",
  { splay = 0, hoofed = false } = {},
): Strike {
  const [humerus, forearm, hand, fingers] = [
    `humerus_${side}`,
    `forearm_${side}`,
    `hand_${side}`,
    `fingers_${side}`,
  ];
  const between = (from: string, to: string) =>
    new THREE.Vector3().subVectors(rig.rest(to), rig.rest(from));
  const [upper, lower, palm] = [
    between(humerus, forearm),
    between(forearm, hand),
    between(hand, fingers),
  ];
  const [thick, long, tip] = [upper.length(), lower.length(), palm.length()];
  const arm = createShaft(upper, new THREE.Vector3(0, 0, 1));
  const paw = createShaft(lower, new THREE.Vector3(1, 0, 0));
  palm.normalize();
  const flatHand = new THREE.Quaternion().setFromUnitVectors(palm, lower.normalize());
  const sole = new THREE.Vector3(Math.cos(splay), -Math.sin(splay), 0);
  const flatToes = new THREE.Quaternion();
  if (!hoofed) flatToes.setFromUnitVectors(sole, palm);

  const bend = new THREE.Quaternion();
  const toes = new THREE.Quaternion();
  const loose = {
    arm: new THREE.Quaternion(),
    paw: new THREE.Quaternion(),
    bend: new THREE.Quaternion(),
    toes: new THREE.Quaternion(),
  };
  const outward = ([x, y, z]: typeof ELBOW | typeof ELBOW_ACROSS) =>
    new THREE.Vector3(x, y, side === "L" ? -z : z);
  const out = outward(ELBOW);
  const over = outward(ELBOW_ACROSS);
  const knuckles = new THREE.Vector3(0, 0, 1);
  const clenched = new THREE.Quaternion();
  const pole = new THREE.Vector3();
  const reached = new THREE.Vector3();
  const raised = new THREE.Vector3();
  const along = new THREE.Vector3();
  const hinge = new THREE.Vector3();
  const face = new THREE.Vector3();
  const held = new THREE.Quaternion();
  let line = 0;
  let steering = false;

  return {
    get line() {
      return line;
    },
    rest: () => {
      line = 0;
      steering = false;
    },
    ease: (wanted, dt) => {
      line += clamp(wanted - line, -dt / EASING, dt / EASING);
    },
    elbow: (from, across) => pole.copy(from).lerp(out, line).lerp(over, across),
    wrist: (shoulder, target, elbow) => {
      const joint = bendLimb(shoulder, target, thick, long + tip, elbow);
      along.subVectors(target, joint).normalize();
      return reached.copy(joint).addScaledVector(along, long);
    },
    pose: (dorsal, bent, dt) => {
      if (line === 0 && !steering) return;
      loose.arm.copy(rig.turnOf(humerus));
      loose.paw.copy(rig.turnOf(forearm));
      loose.bend.copy(loose.paw).invert().multiply(rig.turnOf(hand));
      loose.toes.copy(rig.turnOf(hand)).invert().multiply(rig.turnOf(fingers));
      if (!steering) {
        arm.turn.copy(loose.arm);
        paw.turn.copy(loose.paw);
        bend.copy(loose.bend);
        toes.copy(loose.toes);
        steering = true;
      }
      const straight = line > 0.5;
      const elbow = rig.at(forearm);
      raised.copy(elbow).sub(rig.at(humerus)).normalize();
      along.copy(rig.at(hand)).sub(elbow).normalize();
      if (straight) hinge.crossVectors(raised, along);
      else arm.frontOf(loose.arm, hinge);
      if (straight) face.copy(dorsal);
      else paw.frontOf(loose.paw, face);
      const most = STRAIGHTENING * dt;
      const twisted = arm.follow(raised, hinge, ROLLING * dt);
      const rolled = paw.follow(along, face, ROLLING * dt);
      bend.rotateTowards(straight ? flatHand : loose.bend, most);
      clenched.setFromAxisAngle(knuckles, -bent).multiply(flatToes);
      toes.rotateTowards(straight ? clenched : loose.toes, most);
      const off = Math.max(twisted, rolled, bend.angleTo(loose.bend), toes.angleTo(loose.toes));
      if (line === 0 && off < CLOSE) {
        steering = false;
        return;
      }
      rig.hold(humerus, arm.turn);
      rig.hold(forearm, paw.turn);
      rig.hold(hand, held.copy(paw.turn).multiply(bend));
      rig.hold(fingers, held.multiply(toes));
    },
  };
}
