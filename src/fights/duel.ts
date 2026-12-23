import * as THREE from "three/webgpu";
import type { Beast, Touch } from "../animals/beast.ts";
import { between, clamp, ease, lerp, turnBetween } from "../animals/blend.ts";
import type { LimpPoint } from "../animals/limp.ts";
import type { Fright } from "../animals/species.ts";
import { type Clash, type Script, headingTo, over, until, wounded } from "./scene.ts";

export const unitOf = ({ species }: Beast) => species.scale * species.size;
export const bloodIn = (beast: Beast) => Math.min(1.25, 0.3 + 0.7 * unitOf(beast));
export const UP = new THREE.Vector3(0, 1, 0);
const EDGE = 8.4;
const SPRINT = 3;
const BEYOND = 3;
const COIL = 0.55;
const GLIDE = 0.65;
const ASKEW = 0.6;

export const grip = (): Touch => ({
  at: new THREE.Vector3(),
  normal: new THREE.Vector3(0, 1, 0),
});

export interface Build {
  fore: THREE.Vector3;
  hind: THREE.Vector3;
  arm: number;
}

export interface Approach {
  stop: number;
  turn: number;
  low?: number;
  haste?: number;
  turned?: boolean;
}

export interface Duel extends Clash {
  unit: number;
  preyUnit: number;
  facing: number;
  swift: number;
  way: THREE.Vector3;
  side: THREE.Vector3;
  here: THREE.Vector3;
  there: THREE.Vector3;
  jaws: THREE.Vector3;
  measure: () => void;
  dread: (share: number) => void;
  approach: (how: Approach) => Script;
  play: (
    seconds: number,
    each: (share: number, dt: number) => void,
    fight?: (share: number) => number,
  ) => Script;
  spurt: (
    at: THREE.Vector3,
    count: number,
    speed: number,
    towards: THREE.Vector3,
    spread?: number,
  ) => void;
  wound: (
    noise: "bite" | "crack",
    at: THREE.Vector3,
    count: number,
    speed: number,
    towards: THREE.Vector3,
    spread: number,
  ) => void;
  drip: (
    dt: number,
    often: number,
    at: THREE.Vector3,
    count: number,
    speed: number,
    towards: THREE.Vector3,
    spread: number,
  ) => void;
  stain: (beast: Beast, bone: string, which: 0 | 1, share: number) => void;
  smear: (share: number) => void;
  fell: (push: THREE.Vector3, high: number) => void;
  within: (at: THREE.Vector3) => THREE.Vector3;
  build: (beast: Beast) => Build;
  standoff: (high: number, low?: number) => number;
  finish: (seconds: number) => Script;
}

const TRUNK: readonly LimpPoint[] = [
  "chest",
  "neck",
  "mid",
  "skull",
  "nose",
  "shoulderL",
  "shoulderR",
  "hips",
  "rump",
  "hipL",
  "hipR",
];

export function createDuel(clash: Clash): Duel {
  const { hunter, prey, board, blood, square } = clash;
  const { act } = hunter;
  const { limp } = prey;
  const unit = unitOf(hunter);
  const preyUnit = unitOf(prey);
  const eyes = new THREE.Vector3();
  const mark = new THREE.Vector3();
  const way = new THREE.Vector3();

  const duel: Duel = {
    ...clash,
    unit,
    preyUnit,
    facing: 0,
    swift: 0,
    way,
    side: new THREE.Vector3(),
    here: new THREE.Vector3(),
    there: new THREE.Vector3(),
    jaws: new THREE.Vector3(),
    measure: () => {
      const { here, there, side } = duel;
      hunter.spot(here);
      if (prey.isDown()) there.copy(limp.point("chest"));
      else prey.spot(there);
      duel.facing = headingTo(here, there);
      way.set(Math.cos(duel.facing), 0, -Math.sin(duel.facing));
      side.set(-way.z, 0, way.x);
    },
    dread: (share) => {
      const { fright } = prey.species;
      for (const [name, most] of Object.entries(fright) as [keyof Fright, number][])
        prey.act[name] = most * ease(share);
    },
    *approach({ stop, turn, low = 0, haste = 1.4, turned = false }) {
      const { here, there } = duel;
      const far = Math.hypot(there.x - here.x, there.z - here.z);
      const start = Math.min(far, stop);
      hunter.rise();
      prey.rise();
      hunter.watch(mark);
      prey.watch(eyes);
      prey.walkTo(there.x, there.z, duel.facing + turn, 1.6);
      hunter.walkTo(
        there.x - way.x * start,
        there.z - way.z * start,
        duel.facing,
        Math.max(haste, clash.hurry ?? 0),
      );
      let fear = 0;
      prey.say("alarm");
      yield* until(
        (dt) => {
          fear = Math.min(1, fear + dt * 1.3);
          duel.dread(fear);
          hunter.at("head", eyes);
          prey.at("head", mark);
          hunter.spot(here);
          const left = Math.hypot(there.x - here.x, there.z - here.z) - start;
          const crouch = low * (1 - between(1.2 * unit, 3 * unit, left));
          act.low += (crouch - act.low) * (1 - Math.exp(-dt * 2.6));
          const askew = Math.abs(turnBetween(prey.animal.group.rotation.y, duel.facing + turn));
          return (
            !hunter.isWalking() && ((fear === 1 && !turned) || askew < ASKEW || !prey.isWalking())
          );
        },
        8 + (3 * far) / (hunter.species.gait.pace * unit),
      );
      hunter.spot(here);
      hunter.say("threat");
    },
    *play(seconds, each, fight = () => 0) {
      yield* over(seconds, (share, dt) => {
        each(share, dt);
        if (prey.isDown()) limp.update(dt, fight(share));
      });
    },
    spurt: (at, count, speed, towards, spread = 0.7) => {
      const drops = Math.max(1, Math.round(count * bloodIn(prey)));
      blood.spray({ at, towards, speed, spread, count: drops, size: 0.0056 * Math.max(unit, 0.6) });
    },
    wound: (noise, at, count, speed, towards, spread) => {
      duel.spurt(at, count, speed, towards, spread);
      wounded(clash, noise, at);
    },
    drip: (dt, often, at, count, speed, towards, spread) => {
      if (Math.random() < often * dt) duel.spurt(at, count, speed, towards, spread);
    },
    stain: (beast, bone, which, share) => {
      const { x, y, z } = beast.animal.restOf(bone);
      beast.animal.wear.stains[which].set(x, y, z, share * beast.species.size);
    },
    smear: (share) => {
      const { x, y, z } = hunter.animal.restOf("head");
      const [ahead, down, aside] = hunter.species.mouth;
      const { size } = hunter.species;
      hunter.animal.wear.stains[0].set(x + ahead * 1.16, y + down * 0.95, z + aside, share * size);
    },
    fell: (push, high) => {
      prey.drop();
      limp.topple(push);
      for (const name of TRUNK) limp.shove(name, push.x, push.y, push.z);
      board.step(duel.there.x, duel.there.z, 0.4 * preyUnit, high);
    },
    within: (at) => {
      at.x = Math.min(EDGE, Math.max(-EDGE, at.x));
      at.z = Math.min(EDGE, Math.max(-EDGE, at.z));
      return at;
    },
    build: ({ animal, species }) => {
      const joint = (name: string) => animal.restOf(name).clone();
      const chain = ["humerus_L", "forearm_L", "hand_L", "fingers_L"].map(joint);
      const arm = chain.reduce((sum, at, i) => sum + at.distanceTo(chain[i - 1] ?? at), 0);
      return {
        fore: joint("humerus_L").setZ(0),
        hind: joint("hips"),
        arm: arm * species.scale,
      };
    },
    standoff: (high, low = 0) => {
      const { fore, arm } = duel.build(hunter);
      const { scale } = hunter.species;
      const drop = fore.y * scale - low * 0.4 * unit - high;
      return fore.x * scale + Math.sqrt(Math.max(0.01, (0.9 * arm) ** 2 - drop ** 2));
    },
    *finish(seconds) {
      const [low, gape, pitch, nod, reach] = [act.low, act.gape, act.pitch, act.nod, act.reach];
      const { trunk } = act;
      yield* duel.play(0.6, (t) => {
        const left = 1 - ease(t);
        act.low = low * left;
        act.gape = gape * left;
        act.pitch = pitch * left;
        act.nod = nod * left;
        act.reach = reach * left;
        act.trunk = trunk * left;
        act.snarl = Math.min(act.snarl, left);
        act.lean = act.turn = act.whip = act.roll = 0;
        for (const paw of Object.values(act.paws)) paw.weight = Math.min(paw.weight, left);
      });
      hunter.release();
      hunter.walkTo(square.x, square.z, duel.facing, 0.9);
      yield* duel.play(seconds, () => undefined);
    },
  };
  duel.measure();
  return duel;
}

export interface Stalk {
  stop: number;
  turn: number;
  low: number;
  lands: number;
}

export function* stalk(duel: Duel, { stop, turn, low, lands }: Stalk): Script {
  const { hunter, prey, unit, here, there, way, facing, hurry = 0 } = duel;
  const { act } = hunter;
  if (duel.chased) {
    yield* runDown(duel, stop, lands);
    return;
  }
  const coil = (t: number, from: number) => {
    act.low = lerp(from, 1, ease(t));
    act.wiggle = Math.sin(Math.PI * t);
    act.snarl = ease(t) * 0.7;
  };
  if (hurry < SPRINT) {
    yield* duel.approach({ stop, turn, low, turned: true });
    yield* duel.play(COIL, (t) => coil(t, low));
    return;
  }
  const eyes = new THREE.Vector3();
  const mark = new THREE.Vector3();
  const goal = facing + turn;
  const pace = hurry * hunter.species.gait.pace * unit;
  const far = Math.hypot(there.x - here.x, there.z - here.z);
  const turning = () =>
    Math.abs(turnBetween(prey.animal.group.rotation.y, goal)) / (1.2 * prey.species.agility);
  hunter.rise();
  prey.rise();
  hunter.watch(mark);
  prey.watch(eyes);
  hunter.walkTo(here.x, here.z, facing);
  prey.walkTo(there.x, there.z, goal, 1.6);
  prey.say("alarm");
  let past = 0;
  let fear = 0;
  const look = (dt: number) => {
    past += dt;
    fear = Math.min(1, fear + dt * 1.1);
    duel.dread(fear);
    hunter.at("head", eyes);
    prey.at("head", mark);
  };
  yield* until((dt) => {
    look(dt);
    coil(Math.min(1, past / COIL), 0);
    return past > COIL && !hunter.isWalking() && turning() < (0.9 * far) / pace;
  }, 3);
  act.wiggle = 0;
  hunter.say("threat");
  hunter.walkTo(there.x + way.x * BEYOND, there.z + way.z * BEYOND, facing, hurry);
  const last = here.clone();
  yield* until((dt) => {
    look(dt);
    hunter.spot(here);
    if (dt > 0) duel.swift += (last.distanceTo(here) / dt - duel.swift) * (1 - Math.exp(-dt * 20));
    last.copy(here);
    const left = Math.hypot(there.x - here.x, there.z - here.z);
    act.low += (0.12 - act.low) * (1 - Math.exp(-dt * 7));
    act.gape = 0.4 * (1 - between(stop, stop + 2 * unit, left));
    return left < clamp(lands + duel.swift * FLIGHT * 0.9, stop, stop + 1.5 * unit);
  }, 8);
  prey.drive(there.x, there.z, prey.animal.group.rotation.y);
}

function* runDown(duel: Duel, stop: number, lands: number): Script {
  const { hunter, prey, unit, here, there, way } = duel;
  const { act } = hunter;
  const { gait } = hunter.species;
  const pace = gait.pace * unit;
  const eyes = new THREE.Vector3();
  const mark = new THREE.Vector3();
  const goal = prey.goalOr(new THREE.Vector3());
  const last = here.clone();
  hunter.watch(mark);
  prey.watch(eyes);
  hunter.walkTo(goal.x + way.x * BEYOND, goal.z + way.z * BEYOND, duel.facing, gait.dash);
  let past = 0;
  yield* until((dt) => {
    past += dt;
    duel.measure();
    hunter.at("head", eyes);
    prey.at("head", mark);
    if (dt > 0) duel.swift += (last.distanceTo(here) / dt - duel.swift) * (1 - Math.exp(-dt * 20));
    last.copy(here);
    const ahead = Math.hypot(goal.x - there.x, goal.z - there.z);
    const askew = Math.abs(turnBetween(prey.animal.group.rotation.y, prey.bearing()));
    const wait = ahead * 0.5 + Math.max(0, askew - ASKEW) / (1.2 * prey.species.agility);
    const from = clamp(lands + duel.swift * FLIGHT * 0.9, stop, stop + 1.5 * unit);
    const left = here.distanceTo(there) - from;
    act.low += (0.12 - act.low) * (1 - Math.exp(-dt * 7));
    act.gape = 0.5 * (1 - between(0, 2 * unit, left));
    act.snarl = 0.7;
    hunter.hasten(clamp(left / Math.max(wait, 0.12) / pace, 0.3, gait.dash));
    return left < 0.05 && ahead < 0.2 && (askew < ASKEW || past > 1.4);
  }, 3);
  duel.measure();
  prey.drive(there.x, there.z, prey.animal.group.rotation.y);
}

export const FLIGHT = 0.4;
const STRETCHED = 0.2;
const SETTING = 0.66;

export interface Leap {
  end: THREE.Vector3;
  seconds: number;
  height: number;
  lands: number;
  grips: readonly [Touch, Touch];
  poise?: (near: number) => void;
}

export function* leap(duel: Duel, { end, seconds, height, lands, grips, poise }: Leap): Script {
  const { hunter, board, facing, unit } = duel;
  const { act } = hunter;
  const { size } = hunter.species;
  const from = hunter.spot(new THREE.Vector3());
  const { low, swift } = { low: act.low, swift: duel.swift };
  const launch = clamp((swift * seconds) / Math.max(0.1, from.distanceTo(end)), GLIDE, 2);
  yield* duel.play(seconds, (t) => {
    const go = ease(t) + launch * t * (1 - t) ** 2 - GLIDE * t * t * (1 - t);
    act.air = 4 * t * (1 - t) * height;
    hunter.drive(lerp(from.x, end.x, go), lerp(from.z, end.z, go), facing);
    act.low = lerp(low, 0.5, ease(t * 1.6));
    act.pitch = lerp(0.42, lands, ease(t)) * between(0, 0.18, t);
    act.wiggle = 0;
    act.gape = between(0.3, 0.9, t) * 0.8;
    act.snarl = 1;
    for (const sign of [-1, 1] as const) {
      const fore = act.paws[sign < 0 ? "foreL" : "foreR"];
      hunter.toWorld(0.98 * size, 0.62 * size, sign * 0.17 * size, fore.at);
      const hold = grips[sign < 0 ? 0 : 1];
      const near = between(0.45, 1, t);
      fore.at.lerp(hold.at, near).addScaledVector(UP, Math.sin(Math.PI * near) * 0.14 * unit);
      fore.normal.copy(UP).lerp(hold.normal, near).normalize();
      fore.weight = between(0, 0.22, t);
      fore.curl = 0.25 * (1 - t);
      fore.lined = t > STRETCHED && t < SETTING ? 1 : 0;
      const hind = act.paws[sign < 0 ? "hindL" : "hindR"];
      hunter.toWorld(
        lerp(-1.02, -0.42, between(0.45, 1, t)) * size,
        0.16 * (1 - t) * size,
        sign * 0.15 * size,
        hind.at,
      );
      hind.at.y = Math.max(hind.at.y, board.heightAt(hind.at.x, hind.at.z));
      hind.weight = between(0.2, 0.55, t);
      hind.curl = Math.sin(Math.PI * t) * 0.7;
    }
    if (t > 0.45) poise?.(between(0.45, 1, t));
  });
  act.air = 0;
  for (const name of ["hindL", "hindR"] as const) act.paws[name].weight = act.paws[name].curl = 0;
}
