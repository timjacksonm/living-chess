import * as THREE from "three/webgpu";
import { type Rig, bendLimb } from "./rig.ts";
import type { Species } from "./species.ts";

const STEP = 1 / 120;
const PASSES = 12;
export const GRAVITY = 13;
const FADE = 0.14;

const POINTS = {
  hips: ["hips", 0.17],
  rump: ["tail1", 0.09],
  hipL: ["femur_L", 0.12],
  hipR: ["femur_R", 0.12],
  mid: ["spine2", 0.17],
  chest: ["chest", 0.18],
  neck: ["neck1", 0.13],
  shoulderL: ["humerus_L", 0.09],
  shoulderR: ["humerus_R", 0.09],
  skull: ["head", 0.09],
  nose: ["head", 0.05],
  pawL: ["fingers_L", 0.04],
  pawR: ["fingers_R", 0.04],
  toeL: ["toes_L", 0.04],
  toeR: ["toes_R", 0.04],
  tail3: ["tail3", 0.04],
  tail5: ["tail5", 0.035],
  tip: ["tail6", 0.03],
} as const;
export type LimpPoint = keyof typeof POINTS;
const NAMES = Object.keys(POINTS) as LimpPoint[];

type Tie = readonly [LimpPoint, LimpPoint, number, number];
const FRONT = ["chest", "neck", "shoulderL", "shoulderR"] as const;
const REAR = ["hips", "rump", "hipL", "hipR"] as const;
const rigid = (group: readonly LimpPoint[]): Tie[] =>
  group.flatMap((a, i) => group.slice(i + 1).map((b): Tie => [a, b, 1, 1]));
const TIES: Tie[] = [
  ...rigid(FRONT),
  ...rigid(REAR),
  ["hips", "mid", 0.97, 1.02],
  ["mid", "chest", 0.97, 1.02],
  ["hips", "chest", 0.9, 1.01],
  ["rump", "neck", 0.82, 1.03],
  ["rump", "mid", 0.88, 1.03],
  ["mid", "neck", 0.9, 1.03],
  ["hipL", "shoulderL", 0.66, 1.12],
  ["hipR", "shoulderR", 0.66, 1.12],
  ["hipL", "shoulderR", 0.7, 1.12],
  ["hipR", "shoulderL", 0.7, 1.12],
  ["neck", "skull", 0.86, 1.02],
  ["skull", "nose", 1, 1],
  ["chest", "skull", 0.62, 1.12],
  ["neck", "nose", 0.6, 1.12],
  ["shoulderL", "nose", 0.55, 1.5],
  ["shoulderR", "nose", 0.55, 1.5],
  ["rump", "tail3", 0.96, 1],
  ["tail3", "tail5", 0.96, 1],
  ["tail5", "tip", 0.96, 1],
  ["rump", "tail5", 0.8, 1],
  ["tail3", "tip", 0.8, 1],
  ["hips", "tail3", 0.72, 1.05],
  ["pawL", "pawR", 0.5, 3],
  ["toeL", "toeR", 0.5, 3],
];
const LIMBS = [
  ["shoulderL", "pawL", "chest"],
  ["shoulderR", "pawR", "chest"],
  ["hipL", "toeL", "hips"],
  ["hipR", "toeR", "hips"],
] as const;

interface Point {
  at: THREE.Vector3;
  was: THREE.Vector3;
  girth: number;
  held: boolean;
}

export interface Limp {
  begin: () => void;
  hold: (name: LimpPoint, at: THREE.Vector3 | null) => void;
  shove: (name: LimpPoint, x: number, y: number, z: number) => void;
  launch: (going: THREE.Vector3) => void;
  point: (name: LimpPoint) => THREE.Vector3;
  update: (dt: number, fight: number) => void;
  pose: () => void;
}

interface World {
  heightAt: (x: number, z: number) => number;
  toWorld: (local: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3;
  toLocal: (world: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3;
}

function turnFrom(
  ahead: THREE.Vector3,
  side: THREE.Vector3,
  out: THREE.Quaternion,
): THREE.Quaternion {
  const x = basis[0].copy(ahead).normalize();
  const z = basis[1].copy(side).addScaledVector(x, -side.dot(x)).normalize();
  const y = basis[2].crossVectors(z, x);
  return out.setFromRotationMatrix(matrix.makeBasis(x, y, z));
}
const basis = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
const matrix = new THREE.Matrix4();

export function createLimp(rig: Rig, species: Species, world: World): Limp {
  const { scale, size } = species;
  const muzzle = new THREE.Vector3(...species.mouth);
  const restOf = (name: LimpPoint) => {
    const rest = rig.rest(POINTS[name][0]).clone();
    return name === "nose" ? rest.add(muzzle) : rest;
  };
  const points = Object.fromEntries(
    NAMES.map((name) => [
      name,
      {
        at: new THREE.Vector3(),
        was: new THREE.Vector3(),
        girth: POINTS[name][1] * size * scale,
        held: false,
      },
    ]),
  ) as Record<LimpPoint, Point>;
  const spanOf = (a: LimpPoint, b: LimpPoint) => restOf(a).distanceTo(restOf(b)) * scale;
  const legLength = (names: readonly [string, string, string, string]) =>
    (rig.rest(names[0]).distanceTo(rig.rest(names[1])) +
      rig.rest(names[1]).distanceTo(rig.rest(names[2])) +
      rig.rest(names[2]).distanceTo(rig.rest(names[3]))) *
    scale;
  const foreLength = legLength(["humerus_L", "forearm_L", "hand_L", "fingers_L"]);
  const hindLength = legLength(["femur_L", "tibia_L", "foot_L", "toes_L"]);
  const ties = [
    ...TIES.map(([a, b, low, high]) => ({
      a: points[a],
      b: points[b],
      low: spanOf(a, b) * low,
      high: spanOf(a, b) * high,
    })),
    ...LIMBS.flatMap(([root, end, trunk]) => {
      const long = root.startsWith("shoulder") ? foreLength : hindLength;
      return [
        { a: points[root], b: points[end], low: long * 0.42, high: long * 0.92 },
        { a: points[trunk], b: points[end], low: long * 0.5, high: long * 2 },
      ];
    }),
  ];

  const gap = new THREE.Vector3();
  const pull = new THREE.Vector3();
  const local = new THREE.Vector3();
  const other = new THREE.Vector3();
  const front = new THREE.Quaternion();
  const rear = new THREE.Quaternion();
  const skull = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const frontRest = turnFrom(
    restOf("neck").sub(restOf("chest")),
    restOf("shoulderR").sub(restOf("shoulderL")),
    new THREE.Quaternion(),
  ).invert();
  const rearRest = turnFrom(
    restOf("hips").sub(restOf("rump")),
    restOf("hipR").sub(restOf("hipL")),
    new THREE.Quaternion(),
  ).invert();
  const skullRest = turnFrom(muzzle, new THREE.Vector3(0, 0, 1), new THREE.Quaternion()).invert();
  let owed = 0;
  let clock = 0;
  let gripped: LimpPoint | null = null;

  const solve = () => {
    for (const { a, b, low, high } of ties) {
      gap.subVectors(b.at, a.at);
      const long = Math.max(gap.length(), 1e-5);
      const wanted = Math.min(high, Math.max(low, long));
      if (wanted === long) continue;
      const share = a.held === b.held ? 0.5 : a.held ? 0 : 1;
      if (a.held && b.held) continue;
      gap.multiplyScalar((long - wanted) / long);
      a.at.addScaledVector(gap, share);
      b.at.addScaledVector(gap, share - 1);
    }
  };

  const collide = () => {
    for (const name of NAMES) {
      const point = points[name];
      if (point.held) continue;
      const floor = world.heightAt(point.at.x, point.at.z) + point.girth;
      if (point.at.y >= floor) continue;
      point.at.y = floor;
      point.was.y = Math.min(point.was.y, floor);
      point.was.x += (point.at.x - point.was.x) * 0.45;
      point.was.z += (point.at.z - point.was.z) * 0.45;
    }
  };

  const local2 = (name: LimpPoint, out: THREE.Vector3) => world.toLocal(points[name].at, out);
  const between = (a: LimpPoint, b: LimpPoint, out: THREE.Vector3) =>
    local2(b, out).sub(local2(a, other));

  const limb = (
    upper: string,
    lower: string,
    end: string,
    tip: string,
    goal: LimpPoint,
    body: THREE.Quaternion,
    knee: THREE.Vector3,
  ) => {
    const root = pull.copy(rig.at(upper));
    const instep = gap.subVectors(rig.rest(end), rig.rest(tip));
    const reachPoint = local2(goal, local);
    turn.copy(body);
    const wrist = reachPoint.add(instep.applyQuaternion(turn));
    const joint = bendLimb(
      root,
      wrist,
      rig.rest(upper).distanceTo(rig.rest(lower)),
      rig.rest(lower).distanceTo(rig.rest(end)),
      other.copy(knee).applyQuaternion(body),
    );
    gap.subVectors(joint, root);
    rig.aim(upper, other.subVectors(rig.rest(lower), rig.rest(upper)), gap, body);
    gap.subVectors(wrist, rig.at(lower));
    rig.aim(lower, other.subVectors(rig.rest(end), rig.rest(lower)), gap, body);
    turn.copy(rig.turnOf(lower)).slerp(body, 0.4);
    rig.hold(end, turn);
    rig.hold(tip, turn);
  };

  const elbow = new THREE.Vector3(-1, -0.1, 0);
  const knee = new THREE.Vector3(1, 0.15, 0);
  return {
    begin: () => {
      rig.keep();
      clock = owed = 0;
      for (const name of NAMES) {
        const bone = POINTS[name][0];
        local.copy(rig.at(bone));
        if (name === "nose") local.add(other.copy(muzzle).applyQuaternion(rig.turnOf(bone)));
        const point = points[name];
        world.toWorld(local, point.at);
        point.was.copy(point.at);
        point.held = false;
      }
    },
    hold: (name, at) => {
      const point = points[name];
      if (at) {
        point.held = true;
        point.at.copy(at);
        gripped = name;
      } else {
        point.held = false;
        if (gripped === name) gripped = null;
      }
    },
    shove: (name, x, y, z) => {
      const { was } = points[name];
      was.x -= x * STEP;
      was.y -= y * STEP;
      was.z -= z * STEP;
    },
    launch: ({ x, y, z }) => {
      for (const { at, was } of Object.values(points)) {
        was.lerp(at, 0.65);
        was.x -= x * STEP;
        was.y -= y * STEP;
        was.z -= z * STEP;
      }
    },
    point: (name) => points[name].at,
    update: (dt, fight) => {
      owed = Math.min(owed + dt, 0.1);
      while (owed >= STEP) {
        owed -= STEP;
        clock += STEP;
        NAMES.forEach((name, i) => {
          const point = points[name];
          if (point.held) {
            point.was.copy(point.at);
            return;
          }
          gap.subVectors(point.at, point.was).multiplyScalar(0.995);
          point.was.copy(point.at);
          point.at.add(gap);
          point.at.y -= GRAVITY * STEP * STEP;
          if (fight > 0) {
            const kick = name.startsWith("paw") || name.startsWith("toe") ? 95 : 26;
            const beat = clock * (17 + (i % 5) * 3.1) + i * 2.4;
            const force = kick * size * scale * fight * STEP * STEP;
            point.at.x += Math.sin(beat) * force;
            point.at.y += Math.max(0, Math.cos(beat * 0.9)) * force * 0.8;
            point.at.z += Math.cos(beat * 1.3) * force;
          }
        });
        for (let i = 0; i < PASSES; i++) {
          solve();
          if (i % 3 === 2) collide();
        }
      }
    },
    pose: () => {
      turnFrom(between("chest", "neck", local), between("shoulderL", "shoulderR", gap), front);
      front.multiply(frontRest);
      turnFrom(between("rump", "hips", local), between("hipL", "hipR", gap), rear);
      rear.multiply(rearRest);
      turnFrom(between("skull", "nose", local), between("shoulderL", "shoulderR", gap), skull);
      skull.multiply(skullRest);
      rig.place("hips", local2("hips", local));
      rig.hold("hips", rear);
      rig.hold("spine1", turn.copy(rear).slerp(front, 0.33));
      rig.hold("spine2", turn.copy(rear).slerp(front, 0.66));
      rig.hold("chest", front);
      rig.hold("neck1", turn.copy(front).slerp(skull, 0.35));
      rig.hold("neck2", turn.copy(front).slerp(skull, 0.7));
      rig.hold("head", skull);
      if (gripped) {
        const bone = POINTS[gripped][0];
        local2(gripped, local).sub(rig.at(bone)).add(rig.at("hips"));
        rig.place("hips", local);
      }
      for (const [ending, side] of [
        ["L", -0.12],
        ["R", 0.12],
      ] as const) {
        rig.bend(`scapula_${ending}`, 0);
        limb(
          `humerus_${ending}`,
          `forearm_${ending}`,
          `hand_${ending}`,
          `fingers_${ending}`,
          `paw${ending}`,
          front,
          elbow.setZ(side),
        );
        limb(
          `femur_${ending}`,
          `tibia_${ending}`,
          `foot_${ending}`,
          `toes_${ending}`,
          `toe${ending}`,
          rear,
          knee.setZ(side),
        );
        rig.bend(`lid_up_${ending}`, -0.42);
        rig.bend(`lid_low_${ending}`, 0.1);
      }
      const tail = ["rump", "tail3", "tail5", "tip"] as const;
      for (let i = 0; i < 6; i++) {
        const [a, b] = [tail[i >> 1] ?? "rump", tail[(i >> 1) + 1] ?? "tip"];
        const name = `tail${String(i + 1)}`;
        const next = i < 5 ? `tail${String(i + 2)}` : name;
        const from = i < 5 ? name : "tail5";
        gap.subVectors(rig.rest(i < 5 ? next : "tail6"), rig.rest(from));
        rig.aim(name, gap, between(a, b, local), rear);
      }
      rig.bend("jaw", species.gape - 0.24);
      rig.settle(Math.min(1, clock / FADE));
    },
  };
}
