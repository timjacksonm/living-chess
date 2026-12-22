import * as THREE from "three/webgpu";
import type { Beast } from "../animals/beast.ts";
import { between, ease, lerp } from "../animals/blend.ts";
import type { LimpPoint } from "../animals/limp.ts";
import type { Fright } from "../animals/species.ts";
import { type Clash, type Script, headingTo, over, until, wounded } from "./scene.ts";

export const unitOf = ({ species }: Beast) => species.scale * species.size;
export const UP = new THREE.Vector3(0, 1, 0);
const EDGE = 8.4;

export interface Approach {
  stop: number;
  turn: number;
  low?: number;
  haste?: number;
}

export interface Duel extends Clash {
  unit: number;
  preyUnit: number;
  facing: number;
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
  fell: (push: THREE.Vector3, high: number) => void;
  within: (at: THREE.Vector3) => THREE.Vector3;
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
    way,
    side: new THREE.Vector3(),
    here: new THREE.Vector3(),
    there: new THREE.Vector3(),
    jaws: new THREE.Vector3(),
    measure: () => {
      const { here, there, side } = duel;
      hunter.spot(here);
      if (!prey.isDown()) prey.spot(there);
      duel.facing = headingTo(here, there);
      way.set(Math.cos(duel.facing), 0, -Math.sin(duel.facing));
      side.set(-way.z, 0, way.x);
    },
    dread: (share) => {
      const { fright } = prey.species;
      for (const [name, most] of Object.entries(fright) as [keyof Fright, number][])
        prey.act[name] = most * ease(share);
    },
    *approach({ stop, turn, low = 0, haste = 1.4 }) {
      const { here, there } = duel;
      const far = Math.hypot(there.x - here.x, there.z - here.z);
      const start = Math.min(far, stop);
      hunter.rise();
      prey.rise();
      hunter.watch(mark);
      prey.watch(eyes);
      prey.walkTo(there.x, there.z, duel.facing + turn, 1.6);
      hunter.walkTo(there.x - way.x * start, there.z - way.z * start, duel.facing, haste);
      let fear = 0;
      prey.say("alarm");
      yield* until(
        (dt) => {
          fear = Math.min(1, fear + dt * 1.3);
          duel.dread(fear);
          hunter.at("head", eyes);
          prey.at("head", mark);
          act.low += (low - act.low) * (1 - Math.exp(-dt * 2.6));
          return !hunter.isWalking() && (fear === 1 || !prey.isWalking());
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
      blood.spray({ at, towards, speed, spread, count, size: 0.0056 * Math.max(unit, 0.6) });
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

export interface Leap {
  end: THREE.Vector3;
  seconds: number;
  height: number;
  lands: number;
  grips: readonly [THREE.Vector3, THREE.Vector3];
}

export function* leap(duel: Duel, { end, seconds, height, lands, grips }: Leap): Script {
  const { hunter, board, facing } = duel;
  const { act } = hunter;
  const { size } = hunter.species;
  const from = hunter.spot(new THREE.Vector3());
  yield* duel.play(seconds, (t) => {
    const go = lerp(t, ease(t), 0.35);
    act.air = 4 * t * (1 - t) * height;
    hunter.drive(lerp(from.x, end.x, go), lerp(from.z, end.z, go), facing);
    act.low = lerp(1, 0.4, ease(t * 1.6));
    act.pitch = lerp(0.42, lands, ease(t)) * between(0, 0.18, t);
    act.wiggle = 0;
    act.gape = between(0.3, 0.9, t) * 0.8;
    act.snarl = 1;
    for (const sign of [-1, 1] as const) {
      const fore = act.paws[sign < 0 ? "foreL" : "foreR"];
      hunter.toWorld(0.98 * size, 0.62 * size, sign * 0.17 * size, fore.at);
      fore.at.lerp(grips[sign < 0 ? 0 : 1], between(0.5, 1, t));
      fore.weight = between(0, 0.22, t);
      fore.curl = 0.25 * (1 - t);
      const hind = act.paws[sign < 0 ? "hindL" : "hindR"];
      hunter.toWorld(
        lerp(-1.02, -0.42, between(0.45, 1, t)) * size,
        0.16 * (1 - t) * size,
        sign * 0.15 * size,
        hind.at,
      );
      hind.at.y = Math.max(hind.at.y, board.heightAt(hind.at.x, hind.at.z));
      hind.weight = between(0.28, 0.42, t);
      hind.curl = Math.sin(Math.PI * t) * 0.7;
    }
  });
  hunter.plant();
  act.air = 0;
  for (const name of ["hindL", "hindR"] as const) act.paws[name].weight = act.paws[name].curl = 0;
}
