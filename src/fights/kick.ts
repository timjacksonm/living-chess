import * as THREE from "three/webgpu";
import { between, ease, lerp } from "../animals/blend.ts";
import { GRAVITY } from "../animals/limp.ts";
import { UP, createDuel } from "./duel.ts";
import { type Clash, type Script, until } from "./scene.ts";

export function* kick(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, there, here } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const { size } = hunter.species;
  const spot = new THREE.Vector3();
  const body = new THREE.Vector3();
  const { facing } = duel;

  const strike = function* (reaching: number): Script {
    const target = () =>
      prey.isDown()
        ? body.lerpVectors(limp.point("chest"), limp.point("skull"), 0.35)
        : prey.at("chest", body).addScaledVector(UP, 0.18 * preyUnit);
    let hit = false;
    hunter.spot(here);
    hunter.drive(here.x, here.z, duel.facing);
    yield* duel.play(
      0.95,
      (t) => {
        const up = between(0, 0.42, t) * (1 - between(0.5, 0.64, t));
        act.pitch = lerp(0, 0.82, up) + 0.06 * between(0.5, 0.64, t) * (1 - between(0.8, 1, t));
        act.nod = 0.25 * up - 0.3 * between(0.5, 0.64, t) * (1 - between(0.8, 1, t));
        act.gape = 0.4 * up;
        act.tail = up;
        target();
        for (const sign of [-1, 1] as const) {
          const paw = act.paws[sign < 0 ? "foreL" : "foreR"];
          const beat = Math.sin(t * 26 + (sign < 0 ? 0 : 1.6)) * 0.08 * up;
          hunter.toWorld(0.98 * size, (1.2 + beat) * size, sign * 0.1 * size, spot);
          paw.at
            .copy(body)
            .addScaledVector(duel.side, sign * 0.06 * preyUnit)
            .lerp(spot, up);
          paw.weight = between(0, 0.12, t) * (1 - between(0.84, 1, t));
          paw.curl = 0.9 * up;
        }
        if (hit || t < 0.61) return;
        hit = true;
        duel.wound("crack", body, 75, 1.8, UP, 1);
        if (!prey.isDown()) {
          prey.drop();
          for (const name of ["chest", "neck", "mid", "skull"] as const)
            limp.shove(name, way.x * reaching, -3.2, way.z * reaching);
        } else for (const name of ["chest", "neck", "skull"] as const) limp.shove(name, 0, -3, 0);
        duel.stain(prey, "chest", 0, 0.16);
        const { x, y, z } = hunter.animal.restOf("fingers_L");
        hunter.animal.wear.stains[0].set(x, y, z, 0.14 * size);

        clash.board.step(body.x, body.z, 0.3 * unit, 1);
      },
      () => 0.35,
    );
  };

  if (preyUnit < 0.55 * unit) {
    yield* duel.approach({ stop: 1.02 * unit, turn: Math.PI, haste: 1.7 });
    yield* strike(0.6);
    yield* strike(0);
    yield* duel.finish(0.7);
    return;
  }

  yield* duel.approach({ stop: 2 * unit, turn: Math.PI, haste: 1.7 });
  hunter.walkTo(here.x, here.z, facing + Math.PI, 2.6);
  yield* until((dt) => {
    act.nod += (0.2 - act.nod) * (1 - Math.exp(-dt * 4));
    return !hunter.isWalking();
  }, 3);
  const back = hunter.spot(new THREE.Vector3());
  const nearer = there.clone().addScaledVector(way, -1.32 * unit);
  let hit = false;
  yield* duel.play(0.8, (t) => {
    const up = between(0.1, 0.42, t) * (1 - between(0.62, 0.95, t));
    const out = between(0.3, 0.5, t) * (1 - between(0.56, 0.78, t));
    const go = ease(t * 2.4);
    hunter.drive(
      lerp(back.x, nearer.x, go * 0.8),
      lerp(back.z, nearer.z, go * 0.8),
      facing + Math.PI,
    );
    act.air = 0.3 * unit * up;
    act.pitch = -0.42 * up;
    act.nod = 0.2 + 0.3 * up;
    act.low = 0.6 * between(0, 0.12, t) * (1 - between(0.12, 0.3, t));
    prey.at("chest", body);
    for (const sign of [-1, 1] as const) {
      const paw = act.paws[sign < 0 ? "hindL" : "hindR"];
      hunter.toWorld(-0.55 * size, 0.42 * size, sign * 0.1 * size, spot);
      paw.at.lerpVectors(spot, body, out);
      paw.weight = up;
      paw.curl = 0.8 * (up - out);
    }
    if (hit || t < 0.49) return;
    hit = true;
    duel.stain(prey, "neck1", 0, 0.15);
    duel.wound("crack", body, 130, 2.3, spot.copy(way).setY(0.8), 0.9);
    prey.drop();
    const time = 0.46;
    limp.launch(
      spot
        .copy(way)
        .multiplyScalar(0.8 / time)
        .setY((GRAVITY * time) / 2),
    );
    for (const name of ["skull", "neck", "chest"] as const)
      limp.shove(name, way.x * 2.4, 1.5, way.z * 2.4);
  });
  hunter.plant();
  act.air = act.pitch = 0;
  for (const paw of Object.values(act.paws)) paw.weight = paw.curl = 0;
  clash.board.step(limp.point("mid").x, limp.point("mid").z, 0.45 * preyUnit, 1);
  hunter.spot(here);
  body.lerpVectors(limp.point("chest"), limp.point("skull"), 0.4);
  duel.facing = facing;
  hunter.walkTo(body.x - way.x * 0.98 * unit, body.z - way.z * 0.98 * unit, facing, 2.2);
  yield* until((dt) => {
    limp.update(dt, 0.3);
    act.nod *= Math.exp(-dt * 2.4);
    return !hunter.isWalking();
  }, 4);
  yield* strike(0);
  yield* duel.finish(0.7);
}
