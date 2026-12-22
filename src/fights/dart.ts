import * as THREE from "three/webgpu";
import { between, ease, lerp, turnBetween } from "../animals/blend.ts";
import { FEET } from "../animals/species.ts";
import { type Duel, UP, createDuel } from "./duel.ts";
import { type Clash, type Script, headingTo, until } from "./scene.ts";

const FLANK = 0.4;

export function* dart(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, here, jaws, there } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const spot = new THREE.Vector3();
  const heel = new THREE.Vector3();
  const { size: preySize } = prey.species;
  const flank = way.x * there.z - way.z * there.x > 0 ? 1 : -1;
  const left = flank > 0;

  yield* duel.approach({ stop: 1.05 * preyUnit + 1.2 * unit, turn: Math.PI, haste: 2.2 });
  const { nod } = prey.act;
  yield* duel.play(0.6, (t) => {
    act.arch = 0.6 * Math.sin(Math.PI * t);
    act.snarl = 1;
    act.gape = 0.5 * Math.sin(Math.PI * t);
    act.tail = ease(t);
    act.wiggle = between(0.4, 1, t);
    prey.act.nod = lerp(nod, -0.5, ease(t));
  });

  const nearer = prey.animal.restOf(left ? "foot_L" : "foot_R");
  const tendon = () => prey.at(left ? "foot_L" : "foot_R", heel);
  const beside = (x: number, wide: number) =>
    prey.toWorld(x * preySize, 0, Math.sign(nearer.z) * wide * preySize, new THREE.Vector3());
  const past = beside(0.75, 0.75);
  const behind = beside(-0.15, 0.75);
  tendon();
  const goal = prey.toWorld(
    nearer.x - 0.12 * preySize,
    0,
    nearer.z + Math.sign(nearer.z) * 1.05 * unit * (1 / prey.species.scale),
    new THREE.Vector3(),
  );
  const heading = Math.atan2(-(heel.z - goal.z), heel.x - goal.x);
  act.arch = act.wiggle = 0;
  hunter.walkTo(goal.x, goal.z, heading, 3, [
    { x: past.x, z: past.z },
    { x: behind.x, z: behind.z },
  ]);
  let clock = 0;
  yield* until((dt) => {
    clock += dt;
    act.low = 0.4;
    prey.act.turn += (0.9 * (left ? 1 : -1) - prey.act.turn) * (1 - Math.exp(-dt * 3));
    prey.act.nod += (-0.5 - prey.act.nod) * (1 - Math.exp(-dt * 3));
    prey.act.lean = 0.05 * Math.sin(clock * 9);
    return !hunter.isWalking();
  }, 4);

  hunter.spot(here);
  hunter.drive(here.x, here.z, heading);
  act.aim.copy(tendon());
  yield* duel.play(0.2, (t) => {
    act.aim.copy(tendon());
    act.reach = 0.9 * ease(t);
    act.gape = lerp(1, 0.25, between(0.55, 1, t));
  });
  duel.stain(prey, left ? "foot_L" : "foot_R", 1, 0.08);
  duel.stain(hunter, "head", 0, 0.11);
  duel.wound("bite", hunter.mouth(jaws), 70, 1.6, spot.set(0, 0.7, 0), 1);
  yield* duel.play(0.75, (t, dt) => {
    const tug = Math.sin(t * 30);
    act.aim.copy(tendon()).addScaledVector(UP, tug * 0.03 * unit);
    act.whip = tug * 0.35;
    act.roll = tug * 0.2;
    const give = ease(t);
    prey.act.lean = (left ? 1 : -1) * -0.3 * give + 0.04 * Math.sin(t * 34);
    prey.act.pitch = lerp(prey.species.fright.pitch ?? 0, 0.22, give);
    prey.act.low = lerp(0.2, 0.85, give);
    prey.act.nod = lerp(-0.5, 0.5, give);
    prey.act.gape = 0.95;
    duel.drip(dt, 30, hunter.mouth(jaws), 2, 0.9, spot.set(0, 0.4, 0), 0.9);
  });

  const push = heel.clone().sub(here).setY(0).normalize();
  duel.fell(push.clone().multiplyScalar(1.7).setY(-0.4), 0.6);
  yield* duel.play(
    0.8,
    (t) => {
      act.reach = 0.9 * (1 - ease(t * 2.5));
      act.whip = act.roll = 0;
      act.gape = 0.6;
      act.low = 0.6;
    },
    () => 0.6,
  );
  clash.board.step(limp.point("mid").x, limp.point("mid").z, 0.5 * preyUnit, 1);

  const thick = prey.species.bulk.girth * FLANK * preyUnit;
  const neck = () => throat.lerpVectors(limp.point("neck"), limp.point("skull"), 0.25);
  const throat = new THREE.Vector3();
  neck();
  const spine = limp.point("mid").clone().sub(throat).setY(0);
  const back = Math.min(1.1 * unit, spine.length());
  spine.normalize();
  const perch = throat.clone().addScaledVector(spine, back);
  const ground = clash.board.heightAt(perch.x, perch.z);
  const tall = Math.max(limp.point("chest").y, ground + thick) + 0.32 * thick - ground;
  const aside = here.clone().sub(perch).setY(0);
  aside.addScaledVector(spine, -aside.dot(spine)).normalize();
  const base = perch.clone().addScaledVector(aside, 1.1 * thick + 1.3 * unit);
  hunter.release();
  hunter.walkTo(base.x, base.z, headingTo(base, perch), 3);
  yield* until((dt) => {
    limp.update(dt, 0.4);
    return !hunter.isWalking();
  }, 2.5);
  yield* mount(duel, perch, tall, headingTo(perch, throat));

  act.aim.copy(neck());
  yield* duel.play(
    0.22,
    (t) => {
      act.aim.copy(neck()).addScaledVector(UP, 0.45 * thick);
      act.reach = 0.92 * ease(t);
      act.gape = lerp(1, 0.25, between(0.5, 1, t));
    },
    () => 0.4,
  );
  duel.stain(prey, "neck2", 0, 0.11);
  duel.wound("bite", hunter.mouth(jaws), 130, 1.9, spot.copy(way).multiplyScalar(-0.3).setY(1), 1);
  yield* duel.play(
    0.95,
    (t, dt) => {
      const tug = Math.sin(t * 34) * Math.sin(Math.PI * t);
      act.aim
        .copy(neck())
        .addScaledVector(UP, 0.45 * thick)
        .addScaledVector(aside, tug * 0.1 * unit);
      act.whip = tug * 0.4;
      duel.stain(hunter, "head", 0, 0.12 + 0.05 * t);
      duel.drip(dt, 36, hunter.mouth(jaws), 3, 1.1, spot.set(0, 0.6, 0), 1);
    },
    (t) => 0.4 * (1 - between(0, 0.75, t)),
  );
  const { size } = hunter.species;
  yield* duel.play(1.1, (t) => {
    const up = ease(t * 2.6);
    act.reach = 0.92 * (1 - up);
    act.whip = 0;
    act.low = 0;
    act.pitch = 0.62 * up;
    act.nod = 0.3 * between(0.3, 0.55, t) * (1 - between(0.85, 1, t));
    act.gape = 0.9 * between(0.35, 0.5, t) * (1 - between(0.8, 0.95, t));
    for (const sign of [-1, 1] as const) {
      const paw = act.paws[sign < 0 ? "foreL" : "foreR"];
      hunter.toWorld(0.62 * size, 0.92 * size, sign * 0.12 * size, spot);
      paw.at.lerp(spot, up);
      paw.curl = 0.7 * up;
    }
  });
  if (!clash.bury()) {
    yield* dismount(duel, headingTo(perch, throat), perch, base, tall);
    return;
  }
  yield* duel.play(3.1, (t) => {
    const settle = ease(t * 2.2);
    act.air = tall * (1 - between(0.38, 0.98, t));
    act.pitch = 0.62 * (1 - settle);
    act.nod = act.gape = 0;
    act.snarl = 1 - settle;
    standing(duel, 1);
    for (const name of ["foreL", "foreR"] as const) act.paws[name].curl = 0.7 * (1 - settle);
  });
  hunter.plant();
  hunter.release();
}

function* dismount(
  duel: Duel,
  start: number,
  perch: THREE.Vector3,
  base: THREE.Vector3,
  tall: number,
): Script {
  const { hunter, unit } = duel;
  const { act } = hunter;
  const turn = turnBetween(start, headingTo(perch, base));
  yield* duel.play(0.62, (t) => {
    const go = ease(between(0.25, 1, t));
    act.air = tall * (1 - go) + 4 * go * (1 - go) * 0.4 * unit;
    act.pitch = 0.62 * (1 - ease(t * 2));
    act.nod = act.gape = 0;
    hunter.drive(
      lerp(perch.x, base.x, go),
      lerp(perch.z, base.z, go),
      start + turn * between(0, 0.8, t),
    );
    standing(duel, 1);
    for (const name of ["foreL", "foreR"] as const) act.paws[name].curl = 0;
  });
  hunter.plant();
  hunter.release();
}

function standing({ hunter }: Duel, weight: number) {
  for (const name of FEET) {
    const side = name.endsWith("L") ? "L" : "R";
    const { x, z } = hunter.animal.restOf(
      name.startsWith("hind") ? `toes_${side}` : `fingers_${side}`,
    );
    hunter.toWorld(x, 0, z, hunter.act.paws[name].at);
    hunter.act.paws[name].weight = weight;
  }
}

function* mount(duel: Duel, perch: THREE.Vector3, tall: number, facing: number): Script {
  const { hunter, unit } = duel;
  const { act } = hunter;
  const from = hunter.spot(new THREE.Vector3());
  const start = headingTo(from, perch);
  const turn = turnBetween(start, facing);
  yield* duel.play(
    0.42,
    (t) => {
      act.air = tall * ease(t * 1.2) + 4 * t * (1 - t) * 0.5 * unit;
      hunter.drive(
        lerp(from.x, perch.x, t),
        lerp(from.z, perch.z, t),
        start + turn * between(0.35, 1, t),
      );
      act.pitch = 0.6 * Math.sin(Math.PI * between(0, 0.9, t));
      act.gape = 0.8;
      act.snarl = 1;
      standing(duel, between(0, 0.2, t));
      for (const paw of Object.values(act.paws)) paw.curl = 0.6 * Math.sin(Math.PI * t);
    },
    () => 0.5,
  );
}
