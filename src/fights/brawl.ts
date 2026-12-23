import * as THREE from "three/webgpu";
import { between, clamp, ease, lerp } from "../animals/blend.ts";
import { FLIGHT, type Duel, UP, createDuel, grip, leap, stalk } from "./duel.ts";
import type { Clash, Script } from "./scene.ts";
import { type Fore, LANDS, guard, swipe } from "./swipe.ts";

const STANCE = 0.14;
const REARED = { cat: 0.4, ape: 0.46 } as const;
const SPAN = 0.93;
const BLOW = 0.7;
const NOSE = 0.86;
const BUCKLED = 0.95;
const HASTE = 2.6;
const FORES: readonly Fore[] = ["foreL", "foreR"];

export function* brawl(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, side, there, jaws } = duel;
  const { act } = hunter;
  const { scale, style } = hunter.species;
  const flank = way.x * there.z - way.z * there.x > 0 ? 1 : -1;

  yield* stalk(duel, { stop: 2.1 * unit, turn: flank * 1.6, low: 0.6, lands: 1.5 * unit });

  const { fore, hind, arm } = duel.build(hunter);
  const reared = style === "ape" ? REARED.ape : REARED.cat;
  const spot = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const step = new THREE.Vector3();
  const mark = grip();
  const nape = grip();
  prey.toWorld(1, 0, 0, spot).sub(prey.spot(mid)).setY(0).normalize();
  const facingPrey = Math.atan2(-spot.z, spot.x);
  const near = -(Math.sign(-way.x * spot.z + way.z * spot.x) || 1);

  const aim = () => {
    prey.touch("neck", 0.16, near * 1.25, mark);
    prey.touch("neck", 0.42, near * 0.6, nape);
  };
  const upright =
    (hind.x + (fore.x - hind.x) * Math.cos(STANCE) - (fore.y - hind.y) * Math.sin(STANCE)) * scale;
  const mouthAhead = (hunter.animal.restOf("head").x + hunter.species.mouth[0]) * scale * NOSE;
  const distanceFor = (high: number) => {
    const tall = hunter.at("humerus_L", spot).y;
    return Math.sqrt(Math.max(0.2 * arm * arm, (SPAN * arm) ** 2 - (high - tall) ** 2));
  };
  aim();
  const end = mark.at
    .clone()
    .setY(0)
    .addScaledVector(way, -SPAN * arm - upright);
  const first: Fore = flank > 0 ? "foreR" : "foreL";
  const second: Fore = flank > 0 ? "foreL" : "foreR";
  const paws = [grip(), grip()] as const;
  for (const [i, name] of FORES.entries()) {
    const { at } = paws[i as 0 | 1];
    const rest = hunter.animal.restOf(name === "foreL" ? "fingers_L" : "fingers_R");
    at.copy(end)
      .addScaledVector(way, rest.x * scale)
      .addScaledVector(side, rest.z * scale);
    at.y = clash.board.heightAt(at.x, at.z);
  }
  yield* leap(duel, {
    end,
    seconds: FLIGHT,
    height: 0.16 * unit,
    lands: STANCE,
    grips: paws,
    poise: (near) => {
      guard(hunter, first, mark.at, arm, near);
    },
  });

  const give = unit / (unit + preyUnit);
  const pushed = there.clone();
  const shoved = new THREE.Vector3();
  let clock = 0;
  let spin = 0;
  let turned = 0;
  let reel = 0;
  let weak = 0.15;
  let whipped = 0;
  const stagger = (dt: number) => {
    clock += dt;
    shoved.multiplyScalar(Math.exp(-dt * 4.2));
    spin *= Math.exp(-dt * 4);
    reel *= Math.exp(-dt * 3.4);
    pushed.addScaledVector(shoved, dt);
    turned += spin * dt;
    prey.drive(pushed.x, pushed.z, facingPrey + turned);
    const { act: hurt } = prey;
    const soon = 1 - Math.exp(-dt * 12);
    hurt.turn += (0.75 * whipped * reel - hurt.turn) * soon;
    hurt.lean += (near * 0.2 * reel + 0.03 * Math.sin(clock * 9) - hurt.lean) * soon;
    hurt.nod += (0.3 - 0.55 * reel * (1 - weak) - hurt.nod) * soon;
    hurt.pitch += (-0.12 * weak - hurt.pitch) * soon;
    hurt.low += (Math.min(1, weak + 0.2 * reel) - hurt.low) * (1 - Math.exp(-dt * 7));
    hurt.gape = 0.85;
    aim();
  };
  const hold = (from: THREE.Vector3, target: THREE.Vector3, far: number, dt: number) => {
    hunter.spot(spot);
    const gap = (target.x - from.x) * way.x + (target.z - from.z) * way.z - far;
    const aside = (target.x - from.x) * side.x + (target.z - from.z) * side.z;
    const pull = 1 - Math.exp(-dt * 9);
    step
      .copy(way)
      .multiplyScalar(gap * pull)
      .addScaledVector(side, aside * pull)
      .clampLength(0, HASTE * unit * dt);
    hunter.drive(spot.x + step.x, spot.z + step.z, duel.facing);
  };
  const square = (dt: number) => {
    hunter.at("humerus_L", mid).add(hunter.at("humerus_R", spot)).multiplyScalar(0.5);
    hold(mid, mark.at, distanceFor(mark.at.y), dt);
  };

  const hit = (name: Fore) => {
    const across = name === "foreL" ? 1 : -1;
    const last = name === second;
    shoved.addScaledVector(way, 1.5 * give * unit).addScaledVector(side, across * 2 * give * unit);
    spin += -across * 1.5 * give;
    whipped = across * near;
    reel = 1;
    weak = last ? BUCKLED : 0.45;
    duel.stain(prey, last ? "neck1" : "chest", last ? 0 : 1, 0.09);
    const { x, y, z } = hunter.animal.restOf(name === "foreL" ? "fingers_L" : "fingers_R");
    hunter.animal.wear.stains[1].set(x, y, z, 0.1 * hunter.species.size);
    spot.copy(side).multiplyScalar(across).addScaledVector(way, 0.4).setY(0.5);
    duel.wound("crack", mark.at, 70, 2.4, spot, 0.6);
  };
  const strike = function* (name: Fore, high: number): Script {
    const other = name === "foreL" ? "foreR" : "foreL";
    const sign = name === "foreL" ? -1 : 1;
    const from = { pitch: act.pitch, low: act.low };
    let struck = false;
    yield* duel.play(BLOW, (t, dt) => {
      stagger(dt);
      square(dt);
      const back = between(0, 0.4, t) * (1 - between(0.44, 0.6, t));
      const through = between(0.46, 0.62, t) * (1 - between(0.7, 1, t));
      act.pitch = lerp(from.pitch, high, ease(t * 2.4)) + 0.08 * back - 0.12 * through;
      act.turn = sign * (-0.3 * back + 0.35 * through);
      act.lean = sign * (0.12 * back - 0.16 * through);
      act.low = lerp(from.low, 0.28, ease(t * 2.4)) + 0.2 * through;
      act.gape = 0.8 + 0.2 * through;
      act.snarl = 1;
      swipe(hunter, name, t, mark.at, arm);
      if (name === second) guard(hunter, other, mark.at, arm, 1 - Math.exp(-dt * 14));
      act.paws[name].weight = Math.max(act.paws[name].weight, between(0, 0.2, t));
      if (name === first) act.paws[other].weight = 1 - between(0, 0.08, t);
      if (struck || t < LANDS) return;
      struck = true;
      hit(name);
    });
  };
  yield* strike(first, STANCE);
  yield* strike(second, reared);

  const muzzle = (dt: number) => {
    hold(hunter.spot(mid), nape.at, mouthAhead, dt);
  };
  const footing = (weight: number, soon: number) => {
    for (const name of FORES) {
      const paw = act.paws[name];
      const rest = hunter.animal.restOf(name === "foreL" ? "fingers_L" : "fingers_R");
      hunter.toWorld(rest.x, 0, rest.z, spot);
      spot.y = clash.board.heightAt(spot.x, spot.z);
      paw.at.lerp(spot, soon);
      paw.normal.lerp(UP, soon).normalize();
      paw.curl *= 1 - soon;
      paw.lined = 0;
      paw.weight = weight;
    }
  };
  const settled = { pitch: act.pitch, low: act.low };
  act.turn = act.lean = 0;
  act.aim.copy(nape.at);
  yield* duel.play(0.5, (t, dt) => {
    stagger(dt);
    muzzle(dt);
    const down = ease(t * 1.2);
    act.pitch = lerp(settled.pitch, -0.03, down);
    act.low = lerp(settled.low, 0.3, down);
    footing(1 - between(0.7, 1, t), ease(between(0, 0.7, t)));
    act.aim.copy(nape.at);
    act.reach = ease(between(0.3, 0.95, t));
    act.gape = lerp(1, 0.3, between(0.82, 1, t));
  });
  hunter.mouth(jaws);
  duel.stain(prey, "neck1", 0, 0.13);
  duel.smear(0.11);
  duel.wound("bite", jaws, 100, 1.9, spot.copy(way).multiplyScalar(-0.4).setY(0.9), 0.95);

  yield* duel.play(0.85, (t, dt) => {
    const tug = Math.sin(t * 21);
    const pull = Math.sin(Math.PI * t);
    shoved.addScaledVector(way, -2.2 * dt * unit * give * pull);
    spin += tug * 5 * give * dt;
    stagger(dt);
    muzzle(dt);
    prey.act.lean = near * 0.06 * tug;
    act.aim.copy(nape.at);
    act.reach = 1;
    act.whip = 0.22 * tug * pull;
    act.roll = 0.16 * tug * pull;
    act.low = lerp(0.3, 0.6, ease(t));
    act.gape = 0.3;
    duel.drip(dt, 28, hunter.mouth(jaws), 2, 0.9, spot.set(0, -0.2, 0), 0.8);
  });
  yield* bringDown(duel, near);
}

function* bringDown(duel: Duel, near: number): Script {
  const { hunter, prey, unit, preyUnit, way, side, there, jaws, board } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const spot = new THREE.Vector3();
  const throat = new THREE.Vector3();
  const from = hunter.spot(new THREE.Vector3());
  const gripped = act.aim.clone();
  const neck = () => throat.lerpVectors(limp.point("neck"), limp.point("skull"), 0.3);
  prey.spot(there);
  duel.fell(
    spot
      .copy(way)
      .multiplyScalar(0.9)
      .addScaledVector(side, near * 0.4)
      .setY(-0.8),
    1,
  );
  const stand = new THREE.Vector3();
  const follow = (share: number) => {
    stand.copy(neck()).addScaledVector(way, -1.12 * unit);
    const step = clamp(share, 0, 1);
    hunter.drive(lerp(from.x, stand.x, step), lerp(from.z, stand.z, step), duel.facing);
  };
  yield* duel.play(
    0.75,
    (t, dt) => {
      act.aim.lerpVectors(gripped, neck(), between(0, 0.35, t));
      act.low = lerp(0.6, 0.95, ease(t));
      act.whip *= Math.exp(-dt * 9);
      act.roll *= Math.exp(-dt * 9);
      act.gape = 0.32;
      follow(ease(t));
      duel.drip(dt, 20, hunter.mouth(jaws), 2, 0.8, UP, 0.8);
    },
    (t) => 0.55 * (1 - 0.5 * t),
  );
  board.step(limp.point("mid").x, limp.point("mid").z, 0.5 * preyUnit, 1);
  hunter.spot(from);
  yield* duel.play(
    1.15 + 0.25 * Math.min(1.6, preyUnit / unit),
    (t, dt) => {
      const pulling = Math.sin(Math.PI * between(0.05, 0.85, t));
      const tug = Math.sin(t * 17);
      act.aim.copy(neck()).addScaledVector(side, tug * 0.05 * unit * pulling);
      act.whip = Math.cos(t * 17) * 0.2 * pulling;
      act.roll = tug * 0.14 * pulling;
      const back = 0.09 * unit * pulling * (1 + tug);
      hunter.drive(from.x - way.x * back, from.z - way.z * back, duel.facing);
      duel.drip(dt, 27 * pulling, hunter.mouth(jaws), 3, 1, spot.set(0, 0.3, 0), 0.9);
      duel.stain(prey, "neck1", 0, lerp(0.14, 0.18, t));
      duel.smear(lerp(0.12, 0.16, t));
    },
    (t) => 0.45 * (1 - between(0, 0.8, t)),
  );
  const raised = act.aim.clone();
  yield* duel.play(0.6, (t) => {
    act.aim.copy(raised).addScaledVector(UP, ease(t) * 0.5 * unit);
    act.reach = 1 - ease(t);
    act.whip = act.roll = 0;
    act.gape = lerp(0.32, 0.6, Math.sin(Math.PI * t));
    act.low = 0.95 * (1 - ease(t));
  });
  yield* duel.finish(0.6);
}
