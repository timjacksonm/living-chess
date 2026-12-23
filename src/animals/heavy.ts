import * as THREE from "three/webgpu";
import { between, clamp, ease, lerp } from "./blend.ts";
import { GRAVITY, type Limp, type LimpPoint, NAMES, POINTS, type World } from "./limp.ts";
import { type Rig, createLimb } from "./rig.ts";
import type { Species } from "./species.ts";

const FLAT = 1.46;
const FADE = 0.22;
const STEP = 1 / 120;
const FLANK = 0.4;

const LEGS = [
  { end: "L", sign: -1, hind: false },
  { end: "R", sign: 1, hind: false },
  { end: "L", sign: -1, hind: true },
  { end: "R", sign: 1, hind: true },
] as const;

export function createHeavy(rig: Rig, species: Species, world: World): Limp {
  const { scale, size } = species;
  const muzzle = new THREE.Vector3(...species.mouth);
  const limb = createLimb(rig);
  const tall = rig.rest("hips").y;
  const flank = species.bulk.girth * FLANK * size;
  const points = Object.fromEntries(NAMES.map((name) => [name, new THREE.Vector3()])) as Record<
    LimpPoint,
    THREE.Vector3
  >;
  const legs = LEGS.map((leg) => ({
    ...leg,
    from: new THREE.Vector3(),
    long: (leg.hind
      ? ["femur_L", "tibia_L", "foot_L", "toes_L"]
      : ["humerus_L", "forearm_L", "hand_L", "fingers_L"]
    ).reduce(
      (sum, bone, i, chain) =>
        i === 0 ? 0 : sum + rig.rest(bone).distanceTo(rig.rest(chain[i - 1] ?? bone)),
      0,
    ),
  }));
  const trunk: string[] = [];
  while (rig.has(`trunk${String(trunk.length + 1)}`))
    trunk.push(`trunk${String(trunk.length + 1)}`);

  const start = new THREE.Vector3();
  const drift = new THREE.Vector3();
  const going = new THREE.Vector3();
  const right = new THREE.Vector3();
  const local = new THREE.Vector3();
  const other = new THREE.Vector3();
  const hips = new THREE.Vector3();
  const body = new THREE.Quaternion();
  const roll = new THREE.Quaternion();
  const lay = new THREE.Vector3();
  const knee = new THREE.Vector3();
  let sign = 1;
  let tilt = 0;
  let falling = 0;
  let clock = 0;
  let owed = 0;
  let thrash = 0;
  let jolt = 0;
  let whip = 0;
  let droop = 0;

  const locate = () => {
    for (const name of NAMES) {
      const bone = POINTS[name][0];
      local.copy(rig.at(bone));
      if (name === "nose") local.add(other.copy(muzzle).applyQuaternion(rig.turnOf(bone)));
      world.toWorld(local, points[name]);
    }
  };

  const advance = (fight: number) => {
    clock += STEP;
    const pull = (GRAVITY / (tall * scale)) * 0.95;
    if (tilt < FLAT || falling < 0) falling += Math.sin(tilt + 0.09) * pull * STEP;
    tilt += falling * STEP;
    if (tilt > FLAT) {
      tilt = FLAT;
      jolt = Math.max(jolt, Math.min(1, falling * 0.3));
      falling = falling > 0.9 ? falling * -0.16 : 0;
    }
    going.y -= GRAVITY * STEP;
    drift.addScaledVector(going, STEP);
    if (drift.y < 0) {
      drift.y = 0;
      going.y = 0;
      going.multiplyScalar(1 - 7 * STEP);
    }
    thrash += (fight - thrash) * (1 - Math.exp(-STEP * 9));
    jolt *= 1 - 4.5 * STEP;
    whip += (falling * 0.2 - whip) * (1 - Math.exp(-STEP * 10));
  };

  const lieDown = (
    names: readonly string[],
    restOf: (i: number) => THREE.Vector3,
    thick: number,
  ) => {
    names.forEach((name, i) => {
      const rest = restOf(i);
      local.copy(rest).applyQuaternion(rig.turnOf(name));
      const long = local.length();
      const floor = thick - rig.at(name).y;
      const sink = clamp(Math.max(floor, -long * 0.5), -long * 0.9, long * 0.9);
      const flat = Math.sqrt(long * long - sink * sink);
      const level = Math.max(1e-4, Math.hypot(local.x, local.z));
      lay.set((local.x / level) * flat, sink, (local.z / level) * flat);
      local.lerp(lay, ease(tilt / FLAT));
      rig.aim(name, rest, local);
    });
  };
  const spans = (names: readonly string[]) => (i: number) =>
    i < names.length - 1
      ? other.subVectors(rig.rest(names[i + 1] ?? ""), rig.rest(names[i] ?? ""))
      : other.subVectors(rig.rest(names[i] ?? ""), rig.rest(names[i - 1] ?? ""));
  const tail = Array.from({ length: 6 }, (_, i) => `tail${String(i + 1)}`);

  return {
    begin: () => {
      rig.keep();
      clock = owed = thrash = jolt = whip = droop = 0;
      tilt = 0.12;
      falling = 0.2;
      sign = 1;
      drift.set(0, 0, 0);
      going.set(0, 0, 0);
      locate();
      start.copy(points.hips);
      right.subVectors(points.shoulderR, points.shoulderL).setY(0).normalize();
      for (const leg of legs) leg.from.copy(rig.at(`${leg.hind ? "toes" : "fingers"}_${leg.end}`));
    },
    hold: () => undefined,
    shove: (_name, x, y, z) => {
      const push = x * right.x + z * right.z;
      falling = clamp(falling + push * sign * 0.05, -0.5, 5);
      going.x += x * 0.04;
      going.z += z * 0.04;
      if (y > 0) going.y += y * 0.05;
      else jolt = Math.min(1, jolt - y * 0.07);
    },
    launch: ({ x, y, z }) => {
      going.set(x, y, z);
      falling = Math.max(falling, 1.6);
    },
    topple: (towards) => {
      sign = towards.dot(right) < 0 ? -1 : 1;
    },
    point: (name) => points[name],
    update: (dt, fight) => {
      owed = Math.min(owed + dt, 0.1);
      while (owed >= STEP) {
        owed -= STEP;
        advance(fight);
      }
    },
    pose: () => {
      const lying = ease(tilt / FLAT);
      const buckle = 1 - 0.3 * Math.sin(Math.PI * clamp(tilt / FLAT));
      const lean = Math.sin(tilt) * tall * 0.62 * scale * sign;
      local.set(start.x + drift.x + right.x * lean, 0, start.z + drift.z + right.z * lean);
      const floor = world.heightAt(local.x, local.z);
      local.y = floor + drift.y;
      world.toLocal(local, hips);
      const shake = Math.sin(clock * 31) * jolt;
      hips.y += lerp(tall * buckle, flank, ease(tilt / FLAT) * 0.5 + (1 - Math.cos(tilt)) * 0.5);
      rig.place("hips", hips);
      const kneel = -0.16 * Math.sin(Math.PI * clamp(tilt / 1.1));
      rig.bend("hips", kneel, 0, tilt * sign);
      rig.bend("spine1", -kneel * 0.4 + shake * 0.03, sign * (0.05 * lying - whip * 0.08));
      rig.bend("spine2", -kneel * 0.3 - shake * 0.04, sign * (0.04 * lying - whip * 0.08));
      rig.bend("chest", shake * 0.03, -sign * whip * 0.05, sign * whip * 0.06);
      const breath = Math.sin(clock * 5) * thrash;
      rig.stretch("ribs", 1, 1 - jolt * 0.1 + breath * 0.02, 1 - jolt * 0.05 + breath * 0.04);

      const lolling = 0.22 * lying;
      const jerk = Math.sin(clock * 8.3) * thrash;
      const neckTo = (sag: number) => {
        const yaw = sign * (whip * 0.28 - sag);
        rig.bend("neck1", -lolling * 0.4 + jerk * 0.1, yaw);
        rig.bend("neck2", -lolling * 0.3 + jerk * 0.12, yaw);
        rig.bend("head", lolling * 0.6 - jerk * 0.14, yaw * 0.5, sign * lying * 0.1);
      };
      neckTo(droop);
      const thick = 0.1 * size;
      const head = rig.at("head").y - thick;
      droop = clamp(droop + head * 0.35 * lying, -0.35, 0.55);
      neckTo(droop);

      body.copy(rig.turnOf("chest"));
      roll.copy(rig.turnOf("hips"));
      legs.forEach((leg, i) => {
        const { end, hind, long, from } = leg;
        const under = leg.sign === sign;
        const turned = hind ? roll : body;
        const root = rig.at(`${hind ? "femur" : "humerus"}_${end}`);
        const kick = Math.sin(clock * (9 + i * 1.7) + i * 2.1) * (thrash + jolt * 0.6);
        lay
          .set(
            (hind ? -0.34 : 0.3) + kick * 0.42 + (under ? 0.06 : -0.08),
            -0.9 + Math.abs(kick) * 0.25,
            sign * (under ? 0.02 : 0.2),
          )
          .normalize()
          .multiplyScalar(long * (0.86 - (under ? 0.05 : 0)))
          .applyQuaternion(turned)
          .add(root);
        lay.y = Math.max(lay.y, 0.05 * size);
        const free = between(0.25, 0.95, tilt);
        local.copy(from).lerp(lay, free);
        if (!hind) rig.bend(`scapula_${end}`, 0);
        limb(
          `${hind ? "femur" : "humerus"}_${end}`,
          `${hind ? "tibia" : "forearm"}_${end}`,
          `${hind ? "foot" : "hand"}_${end}`,
          `${hind ? "toes" : "fingers"}_${end}`,
          other.copy(local),
          turned,
          hind ? knee.set(1, 0.15, leg.sign * 0.12) : knee.set(-1, -0.1, leg.sign * 0.12),
        );
      });
      lieDown(tail, spans(tail), species.tail.thick);
      if (trunk.length > 0) lieDown(trunk, spans(trunk), 0.05 * size);
      for (const end of ["L", "R"] as const) {
        rig.bend(`lid_up_${end}`, lerp(-0.2, -0.46, lying));
        rig.bend(`lid_low_${end}`, 0.1);
        rig.bend(`ear_${end}`, 0, 0, 0);
        rig.bend(`lip_${end}`, 0.12 * thrash);
      }
      rig.bend("jaw", species.gape - 0.3 - 0.25 * thrash);
      rig.settle(Math.min(1, clock / FADE));
      locate();
    },
  };
}
