import * as THREE from "three/webgpu";
import { between, ease, lerp } from "../animals/blend.ts";
import { GRAVITY } from "../animals/limp.ts";
import { UP, createDuel, grip } from "./duel.ts";
import { type Clash, type Script, until } from "./scene.ts";

const STOOP = 0.45;
const LONG_KICK = 1.04;
const FORES = [
  ["foreL", -1],
  ["foreR", 1],
] as const;
const HINDS = [
  ["hindL", -1],
  ["hindR", 1],
] as const;

export function* kick(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, there, here, facing } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const { size } = hunter.species;
  const spot = new THREE.Vector3();
  const body = new THREE.Vector3();
  const mark = grip();
  const flank = way.x * there.z - way.z * there.x > 0 ? 1 : -1;
  const small = preyUnit < 0.55 * unit;
  const beside = (around: number) => {
    const right = prey.toWorld(0, 0, 1, spot).sub(prey.spot(body)).setY(0);
    return around * (Math.sign(right.dot(way)) || 1);
  };

  const strike = function* (reaching: number): Script {
    const target = () => {
      if (!prey.isDown()) prey.touch("trunk", 0.75, 0, mark);
      else {
        mark.at.lerpVectors(limp.point("chest"), limp.point("neck"), 0.3);
        mark.at.y += 0.1 * preyUnit;
        mark.normal.copy(UP);
      }
      return mark.at;
    };
    let hit = false;
    hunter.spot(here);
    yield* duel.play(
      0.95,
      (t) => {
        const up = between(0, 0.42, t) * (1 - between(0.5, 0.64, t));
        const down = between(0.5, 0.66, t) * (1 - between(0.78, 1, t));
        hunter.drive(here.x, here.z, duel.facing);
        act.pitch = lerp(0, 0.82, up) - 0.06 * down;
        act.low = STOOP * down;
        act.nod = 0.25 * up - 0.3 * down;
        act.gape = 0.4 * up;
        act.tail = up;
        target();
        for (const [name, sign] of FORES) {
          const paw = act.paws[name];
          const beat = Math.sin(t * 26 + (sign < 0 ? 0 : 1.6)) * 0.08 * up;
          hunter.toWorld(
            lerp(0.55, 0.64, up) * size,
            (lerp(0.35, 1.2, up) + beat) * size,
            sign * 0.1 * size,
            spot,
          );
          paw.at
            .copy(mark.at)
            .addScaledVector(duel.side, sign * 0.07 * unit)
            .lerp(spot, up);
          paw.normal
            .copy(UP)
            .lerp(mark.normal, 1 - up)
            .normalize();
          paw.weight = between(0, 0.12, t) * (1 - between(0.8, 0.98, t));
          paw.curl = 0.45 * up;
          paw.lined = t > 0.43 && t < 0.8 ? 1 : 0;
        }
        if (hit || t < 0.65) return;
        hit = true;
        duel.wound("crack", mark.at, 75, 1.8, UP, 1);
        if (!prey.isDown()) {
          prey.drop();
          limp.topple(duel.side);
          for (const name of ["chest", "neck", "mid", "skull"] as const)
            limp.shove(name, way.x * reaching, -3.2, way.z * reaching);
        } else for (const name of ["chest", "neck", "skull"] as const) limp.shove(name, 0, -3, 0);
        duel.stain(prey, "chest", 0, 0.16);
        const { x, y, z } = hunter.animal.restOf("fingers_L");
        hunter.animal.wear.stains[0].set(x, y, z, 0.14 * size);
        clash.board.step(mark.at.x, mark.at.z, 0.3 * unit, 1);
      },
      () => 0.35,
    );
  };

  if (small) {
    yield* duel.approach({
      stop: duel.standoff(0.4 * preyUnit, STOOP),
      turn: Math.PI,
      haste: 1.7,
    });
    yield* strike(0.6);
    yield* strike(0);
    yield* duel.finish(0.7);
    return;
  }

  const wide = prey.species.bulk.trunk[2] * prey.species.scale;
  yield* duel.approach({
    stop: LONG_KICK * unit + wide + 0.35 * unit,
    turn: flank * 1.6,
    haste: 1.7,
    turned: true,
  });
  hunter.walkTo(here.x, here.z, facing + Math.PI, 2.6);
  yield* until((dt) => {
    act.nod += (0.2 - act.nod) * (1 - Math.exp(-dt * 4));
    act.snarl = 0.6;
    return !hunter.isWalking();
  }, 3);
  const near = beside(-1.35);
  const back = hunter.spot(new THREE.Vector3());
  const nearer = prey.spot(new THREE.Vector3()).addScaledVector(way, -wide - LONG_KICK * unit);
  const marks = [grip(), grip()] as const;
  let hit = false;
  yield* duel.play(0.95, (t) => {
    const up = between(0.3, 0.52, t) * (1 - between(0.68, 0.95, t));
    const out = between(0.44, 0.58, t) * (1 - between(0.64, 0.82, t));
    const go = ease(t * 2.1);
    hunter.drive(lerp(back.x, nearer.x, go), lerp(back.z, nearer.z, go), facing + Math.PI);
    act.air = 0.26 * unit * up;
    act.pitch = -0.42 * up;
    act.nod = 0.2 + 0.35 * up;
    act.low = 0.6 * between(0.12, 0.28, t) * (1 - between(0.28, 0.46, t));
    for (const [i, [name, sign]] of HINDS.entries()) {
      const paw = act.paws[name];
      const { at, normal } = marks[i as 0 | 1];
      if (!hit) prey.touch("trunk", i === 0 ? 0.62 : 0.8, near, marks[i as 0 | 1]);
      hunter.toWorld(-0.52 * size, 0.44 * size, sign * 0.1 * size, spot);
      paw.at.lerpVectors(spot, at, out);
      paw.normal.copy(UP).lerp(normal, out).normalize();
      paw.weight = between(0.3, 0.42, t) * (1 - between(0.84, 0.96, t));
      paw.curl = 0.8 * (up - out);
    }
    if (hit || t < 0.57) return;
    hit = true;
    body.lerpVectors(marks[0].at, marks[1].at, 0.5);
    duel.stain(prey, "chest", 0, 0.15);
    duel.wound("crack", body, 130, 2.3, spot.copy(way).setY(0.8), 0.9);
    prey.drop();
    limp.topple(way);
    const time = 0.46;
    limp.launch(
      spot
        .copy(way)
        .multiplyScalar((0.55 + 0.4 * (unit / (unit + preyUnit))) / time)
        .setY((GRAVITY * time) / 2.6),
    );
    for (const name of ["skull", "neck", "chest", "mid"] as const)
      limp.shove(name, way.x * 2.4, 1.2, way.z * 2.4);
  });
  act.air = act.pitch = act.low = 0;
  clash.board.step(limp.point("mid").x, limp.point("mid").z, 0.45 * preyUnit, 1);
  body.lerpVectors(limp.point("chest"), limp.point("neck"), 0.3);
  const stop = duel.standoff(clash.board.heightAt(body.x, body.z) + 0.3 * preyUnit, STOOP);
  duel.facing = facing;
  hunter.walkTo(body.x - way.x * stop, body.z - way.z * stop, facing, 2.2);
  yield* until((dt) => {
    limp.update(dt, 0.3);
    act.nod *= Math.exp(-dt * 2.4);
    return !hunter.isWalking();
  }, 4);
  yield* strike(0);
  yield* strike(0);
  yield* duel.finish(0.7);
}
