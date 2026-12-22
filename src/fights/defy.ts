import * as THREE from "three/webgpu";
import type { FootName, Style } from "../animals/species.ts";
import { between, clamp, ease, lerp, turnBetween } from "../animals/blend.ts";
import type { Beast } from "../animals/beast.ts";
import { type Duel, createDuel, unitOf } from "./duel.ts";
import type { Clash, Script } from "./scene.ts";

const FORES = [
  ["foreL", -1],
  ["foreR", 1],
] as const;
const ROOM = 0.8;
const FACE = 0.3;
const GAP = 0.35;
const RECOIL = 0.5;
const SCRATCH = 0.075;
const CHARGE = 5;
const REACH = 0.94;
const YIELD = 0.2;

interface Blow {
  seconds: number;
  hits: readonly number[];
  noise: "bite" | "crack";
  reach: number;
  show: (t: number, duel: Duel, target: THREE.Vector3) => void;
}

const spot = new THREE.Vector3();
const shoulder = new THREE.Vector3();
const paw = ({ prey }: Duel, name: FootName) => prey.act.paws[name];
const withinReach = ({ prey, build }: Duel, name: FootName) => {
  const { at } = prey.act.paws[name];
  prey.at(name === "foreL" ? "humerus_L" : "humerus_R", shoulder);
  at.sub(shoulder)
    .clampLength(0, REACH * build(prey).arm)
    .add(shoulder);
};
const before = ({ prey }: Duel, x: number, y: number, z: number) => {
  const { size } = prey.species;
  return prey.toWorld(x * size, y * size, z * size, spot);
};

const SWIPES: Blow = {
  seconds: 1.15,
  hits: [0.36, 0.74],
  noise: "crack",
  reach: 1.12,
  show: (t, duel, target) => {
    const { act } = duel.prey;
    const up = between(0, 0.2, t) * (1 - between(0.86, 1, t));
    act.pitch = 0.26 * up;
    act.gape = 0.85 * up;
    act.snarl = 1;
    act.low = 0.25 * (1 - up);
    act.turn = 0.3 * Math.sin(t * Math.PI * 2) * up;
    for (const [i, [name, sign]] of FORES.entries()) {
      const from = i * 0.38;
      const raised = between(from, from + 0.22, t);
      const across = between(from + 0.24, from + 0.5, t);
      const held = raised * (1 - between(from + 0.46, from + 0.6, t));
      const hand = paw(duel, name);
      hand.at
        .copy(before(duel, 0.72, 1.02, sign * 0.42))
        .lerp(target, Math.sin(Math.PI * Math.min(across, 0.5)))
        .addScaledVector(duel.side, sign * lerp(0, 0.3, between(0.5, 1, across)) * duel.preyUnit);
      hand.weight = held;
      hand.curl = 0.6 * (1 - across);
    }
  },
};

const SLAM: Blow = {
  seconds: 0.95,
  hits: [0.6],
  noise: "bite",
  reach: 1.05,
  show: (t, duel, target) => {
    const { act } = duel.prey;
    const up = between(0, 0.36, t) * (1 - between(0.44, 0.62, t));
    const down = between(0.44, 0.62, t) * (1 - between(0.82, 1, t));
    act.pitch = 0.6 * up;
    act.gape = between(0, 0.2, t) * (1 - 0.7 * between(0.56, 0.66, t));
    act.snarl = 1;
    act.low = 0.3 * down;
    act.reach = 0.7 * down;
    act.aim.copy(target);
    for (const [name, sign] of FORES) {
      const hand = paw(duel, name);
      hand.at
        .copy(before(duel, lerp(0.6, 0.98, down), lerp(1.05, 0.34, down), sign * 0.16))
        .lerp(target, 0.4 * down);
      hand.weight = between(0, 0.16, t) * (1 - between(0.8, 0.98, t));
      hand.curl = 0.7 * up;
    }
  },
};

const GORE: Blow = {
  seconds: 0.95,
  hits: [0.4],
  noise: "crack",
  reach: 1.02,
  show: (t, duel) => {
    const { act } = duel.prey;
    const down = between(0, 0.24, t) * (1 - between(0.3, 0.46, t));
    const toss = between(0.32, 0.5, t) * (1 - between(0.66, 1, t));
    act.nod = -0.5 * down + 0.5 * toss;
    act.pitch = 0.12 * toss;
    act.trunk = lerp(-0.8, 0.6, between(0.34, 0.56, t)) * (1 - between(0.8, 1, t));
    act.turn = 0.3 * toss;
    act.snarl = 1;
    act.gape = 0.6 * toss;
    act.low = 0;
  },
};

const HOOVES: Blow = {
  seconds: 1.05,
  hits: [0.58],
  noise: "crack",
  reach: 0.72,
  show: (t, duel, target) => {
    const { act } = duel.prey;
    const up = between(0, 0.36, t) * (1 - between(0.48, 0.64, t));
    const down = between(0.48, 0.62, t) * (1 - between(0.76, 0.96, t));
    act.pitch = 0.8 * up;
    act.nod = 0.25 * up - 0.2 * down;
    act.gape = 0.5 * up;
    act.tail = up;
    act.low = 0.2 * down;
    for (const [name, sign] of FORES) {
      const hoof = paw(duel, name);
      const beat = Math.sin(t * 30 + (sign < 0 ? 0 : 1.7)) * 0.1 * up;
      hoof.at
        .copy(before(duel, 0.64, lerp(0.4, 1.2, up) + beat, sign * 0.1))
        .lerp(target, 0.75 * down);
      hoof.weight = between(0, 0.12, t) * (1 - between(0.78, 0.96, t));
      hoof.curl = 0.9 * up;
    }
  },
};

const NIP: Blow = {
  seconds: 0.74,
  hits: [0.52],
  noise: "bite",
  reach: 1.05,
  show: (t, duel, target) => {
    const { act } = duel.prey;
    const lunge = Math.sin(Math.PI * t);
    act.arch = 0.4 * (1 - lunge);
    act.tail = 1;
    act.snarl = 1;
    act.air = 4 * t * (1 - t) * 0.3 * duel.preyUnit;
    act.pitch = 0.3 * Math.sin(Math.PI * between(0, 0.8, t));
    act.aim.copy(target);
    act.reach = 0.9 * between(0.2, 0.5, t) * (1 - between(0.62, 0.9, t));
    act.gape = lerp(1, 0.25, between(0.42, 0.54, t));
  },
};

const BLOWS: Record<Style, Blow> = {
  cat: SWIPES,
  ape: SLAM,
  tusker: GORE,
  hoof: HOOVES,
  dart: NIP,
};

const isLow = (hunter: Beast, prey: Beast) => unitOf(prey) < 0.55 * unitOf(hunter);

export function hasRoom(hunter: Beast, prey: Beast): boolean {
  const { species, animal } = hunter;
  const low = isLow(hunter, prey);
  const front = animal.restOf(low ? "fingers_L" : "head").x * species.scale;
  const face = low ? front : front + FACE * unitOf(hunter);
  const { reach } = BLOWS[prey.species.style];
  hunter.spot(spot);
  const far = spot.distanceTo(prey.spot(shoulder));
  return far + YIELD * unitOf(prey) > face + (reach + GAP) * unitOf(prey);
}

export function* defy(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, here, there } = duel;
  const blow = BLOWS[prey.species.style];
  const { act } = hunter;
  const target = new THREE.Vector3();
  const low = isLow(hunter, prey);
  const origin = hunter.spot(new THREE.Vector3());
  const ahead = () => {
    hunter.spot(here);
    const along = (at: THREE.Vector3) => (at.x - here.x) * way.x + (at.z - here.z) * way.z;
    if (low) return along(hunter.at("fingers_L", target));
    return Math.max(along(hunter.mouth(target)), along(hunter.at("head", target)) + FACE * unit);
  };
  const meeting = ahead() + blow.reach * preyUnit;
  const gap = GAP * preyUnit;
  const aim = () => hunter.at(low ? "hand_R" : "head", target);

  yield* duel.approach({
    stop: meeting + ROOM * Math.max(unit, preyUnit),
    turn: Math.PI,
    haste: 1.6,
  });
  const dread = { ...prey.act };
  prey.say("threat");
  yield* duel.play(0.42, (t) => {
    const left = 1 - ease(t);
    prey.act.low = dread.low * left + 0.2 * (1 - left);
    prey.act.arch = dread.arch * left;
    prey.act.pitch = dread.pitch * left;
    prey.act.nod = lerp(dread.nod, 0.2, ease(t));
    prey.act.gape = lerp(dread.gape, 0.9, ease(t));
    prey.act.snarl = 1;
    act.snarl = 0.6 * ease(t);
  });

  hunter.spot(here);
  prey.spot(there);
  const nearest = here.distanceTo(there) + YIELD * preyUnit;
  const meet = Math.min(ahead() + blow.reach * preyUnit + gap, nearest);
  const contact = here.clone().addScaledVector(way, meet);
  const facing = prey.animal.group.rotation.y;
  const turn = turnBetween(facing, duel.facing + Math.PI);
  const long = there.distanceTo(contact);
  yield* duel.play(0.22 + long / (CHARGE * Math.min(1.1, preyUnit)), (t) => {
    const go = t * t * (1.6 - 0.6 * t);
    prey.drive(
      lerp(there.x, contact.x, go),
      lerp(there.z, contact.z, go),
      facing + turn * ease(t * 2),
    );
    prey.act.nod = 0.2 * (1 - ease(t));
    act.low = lerp(0, 0.4, ease(t));
    act.gape = 0.75 * ease(t);
    act.nod = -0.12 * ease(t);
  });
  const from = here.clone();
  const shaken = clamp((preyUnit / unit) * RECOIL, 0.12, 0.7) * unit;
  const give = Math.min(shaken, from.distanceTo(origin) + YIELD * unit);
  const first = blow.hits[0]!;
  const { low: guard, gape: bared, nod: bent } = act;
  let struck = 0;
  yield* duel.play(blow.seconds, (t) => {
    aim();
    const closer = gap * ease((t / first) * 1.2);
    prey.drive(contact.x - way.x * closer, contact.z - way.z * closer, facing + turn);
    blow.show(t, duel, target);
    for (const [name] of FORES) if (paw(duel, name).weight > 0) withinReach(duel, name);
    const back = ease((t - first) / (1 - first));
    hunter.drive(from.x - way.x * give * back, from.z - way.z * give * back, duel.facing);
    const flinch = between(first - 0.04, first + 0.08, t) * (1 - 0.6 * between(0.7, 1, t));
    act.nod = lerp(bent, 0.42, flinch);
    act.turn = -0.45 * flinch;
    act.pitch = 0.14 * flinch;
    act.lean = 0.06 * flinch;
    act.low = lerp(guard, 0.55, flinch);
    act.gape = lerp(bared, 0.85, flinch);
    act.snarl = 1;
    const next = blow.hits[struck];
    if (next === undefined || t < next) return;
    struck++;
    duel.stain(hunter, low ? "hand_R" : "neck2", 1, SCRATCH);
    duel.spurt(target, low ? 14 : 34, 1.3, spot.copy(way).multiplyScalar(-0.6).setY(0.7), 0.9);
    prey.sound(blow.noise, 0.7, target);
    hunter.say(struck === 1 ? "scream" : "threat");
  });

  const wound = { ...act };
  const spent = { ...prey.act };
  prey.release();
  prey.rise();
  hunter.spot(here);
  prey.walkTo(
    contact.x + way.x * 0.25 * preyUnit,
    contact.z + way.z * 0.25 * preyUnit,
    duel.facing + Math.PI,
    1.2,
  );
  hunter.release();
  hunter.rise();
  hunter.walkTo(here.x, here.z, duel.facing, 1);
  yield* duel.play(0.55, (t) => {
    const left = 1 - ease(t);
    for (const name of ["nod", "turn", "pitch", "lean", "gape"] as const)
      act[name] = wound[name] * left;
    act.low = lerp(wound.low, 0.35, ease(t));
    act.snarl = 1;
    for (const name of ["nod", "pitch", "gape", "tail", "arch"] as const)
      prey.act[name] = spent[name] * left;
    prey.act.snarl = 1;
  });
}
