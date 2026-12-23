import * as THREE from "three/webgpu";
import { between, clamp, lerp } from "../animals/blend.ts";
import type { Fright } from "../animals/species.ts";
import type { Spot } from "../board/paths.ts";
import { unitOf } from "./duel.ts";
import { type Clash, type Script, headingTo, until } from "./scene.ts";

const NOTICE = 0.55;
const NERVE = 0.35;
const FLEEING = 0.9;
const CLOSING = 0.12;
const CORNERED = 1.1;
const BROADSIDE = 1.35;
const PAST = 3;

export function* chase(clash: Clash, refuge: Spot): Script {
  const { hunter, prey, hurry = 0 } = clash;
  const [unit, preyUnit] = [unitOf(hunter), unitOf(prey)];
  const { gait } = hunter.species;
  const here = hunter.spot(new THREE.Vector3());
  const there = prey.spot(new THREE.Vector3());
  const eyes = new THREE.Vector3();
  const mark = new THREE.Vector3();
  const start = { x: there.x, z: there.z };
  const pace = gait.pace * unit;
  const eager = Math.max(hurry, Math.min(gait.dash, 1.8));
  const away = headingTo(start, refuge);
  const run = new THREE.Vector3(Math.cos(away), 0, -Math.sin(away));
  const bend = Math.sign(Math.sin(away - headingTo(here, start))) || 1;
  const touching = 0.7 * (unit + preyUnit);
  let fear = 0;
  const look = (dt: number, most: number) => {
    fear += (most - fear) * (1 - Math.exp(-dt * 4));
    for (const [name, full] of Object.entries(prey.species.fright) as [keyof Fright, number][])
      prey.act[name] = full * fear;
    hunter.at("head", eyes);
    prey.at("head", mark);
    hunter.spot(here);
    prey.spot(there);
  };

  hunter.rise();
  prey.rise();
  hunter.watch(mark);
  prey.watch(eyes);
  prey.say("alarm");
  prey.walkTo(start.x, start.z, lerp(headingTo(start, here), away, 0.5), 1.6);
  hunter.walkTo(start.x, start.z, headingTo(here, start), eager);
  let past = 0;
  yield* until((dt) => {
    past += dt;
    look(dt, 0.6);
    const left = here.distanceTo(there) - touching;
    return past > 0.3 && left < eager * pace * NOTICE;
  }, 6);

  const swift = prey.species.gait.dash * FLEEING;
  prey.say("scream");
  prey.walkTo(refuge.x, refuge.z, away + bend * BROADSIDE, swift);
  hunter.walkTo(refuge.x + run.x * PAST, refuge.z + run.z * PAST, away, eager, [start]);
  const last = there.clone();
  let speed = 0;
  yield* until((dt) => {
    look(dt, NERVE);
    hunter.act.gape = 0.35 * between(3 * unit, 1.5 * unit, here.distanceTo(there));
    hunter.act.snarl = 0.6;
    if (dt > 0) speed += (last.distanceTo(there) / dt - speed) * (1 - Math.exp(-dt * 8));
    last.copy(there);
    const ahead = Math.hypot(refuge.x - there.x, refuge.z - there.z);
    const behind = here.distanceTo(there) + ahead - touching;
    const seconds = ahead / Math.max(speed, 0.8) + CLOSING;
    hunter.hasten(clamp(behind / seconds / pace, 0.5, gait.dash));
    return ahead < CORNERED * preyUnit || !prey.isWalking();
  }, 6);
}
