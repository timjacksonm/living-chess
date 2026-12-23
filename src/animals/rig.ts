import * as THREE from "three/webgpu";

const ACROSS = new THREE.Vector3(0, 0, 1);
const UPWARD = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(1, 0, 0);

interface Joint {
  bone: THREE.Bone;
  parent: number;
  rest: THREE.Vector3;
  offset: THREE.Vector3;
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  swing: THREE.Quaternion;
  kept: THREE.Quaternion;
}

export interface Rig {
  has: (name: string) => boolean;
  rest: (name: string) => THREE.Vector3;
  at: (name: string) => THREE.Vector3;
  turnOf: (name: string) => THREE.Quaternion;
  place: (name: string, at: THREE.Vector3) => void;
  bend: (name: string, pitch: number, yaw?: number, roll?: number) => void;
  stretch: (name: string, x: number, y: number, z: number) => void;
  aim: (name: string, from: THREE.Vector3, to: THREE.Vector3, body?: THREE.Quaternion) => void;
  hold: (name: string, turn: THREE.Quaternion) => void;
  keep: () => void;
  settle: (share?: number) => void;
}

export function createRig(bones: readonly THREE.Bone[]): Rig {
  const order = new Map(bones.map((bone, i) => [bone.name, i]));
  const joints: Joint[] = [];
  for (const bone of bones) {
    const parent = bone.parent instanceof THREE.Bone ? (order.get(bone.parent.name) ?? -1) : -1;
    const base = joints[parent]?.rest;
    if (parent >= joints.length) throw new Error(`${bone.name} comes before its parent`);
    const offset = bone.position.clone();
    joints.push({
      bone,
      parent,
      offset,
      rest: base ? base.clone().add(offset) : offset.clone(),
      at: new THREE.Vector3(),
      turn: new THREE.Quaternion(),
      swing: new THREE.Quaternion(),
      kept: new THREE.Quaternion(),
    });
  }
  const find = (name: string): Joint => {
    const joint = joints[order.get(name) ?? -1];
    if (!joint) throw new Error(`the skeleton has no ${name}`);
    return joint;
  };
  const refresh = (joint: Joint) => {
    const parent = joints[joint.parent];
    if (parent) {
      joint.at.copy(joint.offset).applyQuaternion(parent.turn).add(parent.at);
      joint.turn.multiplyQuaternions(parent.turn, joint.swing);
    } else {
      joint.turn.copy(joint.swing);
    }
  };
  const chain = (joint: Joint) => {
    const parent = joints[joint.parent];
    if (parent) chain(parent);
    refresh(joint);
  };
  const roots = joints.filter((joint) => joint.parent < 0);
  for (const root of roots) root.at.copy(root.rest);
  for (const joint of joints) refresh(joint);

  const back = new THREE.Quaternion();
  const first = new THREE.Quaternion();
  const second = new THREE.Quaternion();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const hold = (name: string, turn: THREE.Quaternion) => {
    const joint = find(name);
    chain(joint);
    const parent = joints[joint.parent];
    joint.swing.copy(turn);
    if (parent) joint.swing.premultiply(back.copy(parent.turn).invert());
    refresh(joint);
  };
  return {
    has: (name) => order.has(name),
    rest: (name) => find(name).rest,
    at: (name) => {
      const joint = find(name);
      chain(joint);
      return joint.at;
    },
    turnOf: (name) => {
      const joint = find(name);
      chain(joint);
      return joint.turn;
    },
    place: (name, at) => {
      find(name).at.copy(at);
    },
    bend: (name, pitch, yaw = 0, roll = 0) => {
      const { swing } = find(name);
      swing.setFromAxisAngle(ACROSS, pitch);
      if (yaw !== 0) swing.premultiply(first.setFromAxisAngle(UPWARD, yaw));
      if (roll !== 0) swing.multiply(second.setFromAxisAngle(AHEAD, roll));
    },
    stretch: (name, x, y, z) => {
      find(name).bone.scale.set(x, y, z);
    },
    aim: (name, from, to, body) => {
      a.copy(from).normalize();
      if (body) a.applyQuaternion(body);
      first.setFromUnitVectors(a, b.copy(to).normalize());
      if (body) first.multiply(body);
      hold(name, first);
    },
    hold,
    keep: () => {
      for (const joint of joints) joint.kept.copy(joint.swing);
    },
    settle: (share = 1) => {
      for (const joint of joints) {
        if (share < 1) joint.swing.slerp(joint.kept, 1 - share);
        refresh(joint);
        joint.bone.quaternion.copy(joint.swing);
        if (joint.parent < 0) joint.bone.position.copy(joint.at);
      }
    },
  };
}

const reach = new THREE.Vector3();
const pole = new THREE.Vector3();
const elbow = new THREE.Vector3();

export function bendLimb(
  root: THREE.Vector3,
  end: THREE.Vector3,
  upper: number,
  lower: number,
  towards: THREE.Vector3,
): THREE.Vector3 {
  reach.subVectors(end, root);
  const span = Math.min(
    Math.max(reach.length(), Math.abs(upper - lower) + 1e-4),
    upper + lower - 1e-4,
  );
  reach.normalize();
  const along = (upper * upper - lower * lower + span * span) / (2 * span);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  pole.copy(towards).addScaledVector(reach, -towards.dot(reach)).normalize();
  return elbow.copy(root).addScaledVector(reach, along).addScaledVector(pole, out);
}

export type Limb = (
  upper: string,
  lower: string,
  end: string,
  tip: string,
  goal: THREE.Vector3,
  body: THREE.Quaternion,
  knee: THREE.Vector3,
) => void;

const RISE = 9;

export function createLimb(rig: Rig, sunk?: (at: THREE.Vector3) => number): Limb {
  const root = new THREE.Vector3();
  const wrist = new THREE.Vector3();
  const gap = new THREE.Vector3();
  const other = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  return (upper, lower, end, tip, goal, body, knee) => {
    root.copy(rig.at(upper));
    wrist.subVectors(rig.rest(end), rig.rest(tip)).applyQuaternion(body).add(goal);
    wrist.y += sunk?.(wrist) ?? 0;
    const thigh = rig.rest(upper).distanceTo(rig.rest(lower));
    const shin = rig.rest(lower).distanceTo(rig.rest(end));
    other.copy(knee).applyQuaternion(body);
    let joint = bendLimb(root, wrist, thigh, shin, other);
    const deep = sunk?.(joint) ?? 0;
    if (deep > 0) {
      other.y += (deep / thigh) * RISE;
      joint = bendLimb(root, wrist, thigh, shin, other);
    }
    gap.subVectors(joint, root);
    rig.aim(upper, other.subVectors(rig.rest(lower), rig.rest(upper)), gap, body);
    gap.subVectors(wrist, rig.at(lower));
    rig.aim(lower, other.subVectors(rig.rest(end), rig.rest(lower)), gap, body);
    turn.copy(rig.turnOf(lower)).slerp(body, 0.4);
    rig.hold(end, turn);
    if (sunk) {
      gap.subVectors(goal, rig.at(end));
      rig.aim(end, other.subVectors(rig.rest(tip), rig.rest(end)), gap, turn);
    }
    rig.hold(tip, turn);
  };
}
