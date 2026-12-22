import * as THREE from "three/webgpu";
import { between, ease, lerp } from "../animals/blend.ts";
import { UP, createDuel, leap } from "./duel.ts";
import type { Clash, Script } from "./scene.ts";

export function* maul(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, side, there, jaws } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const { size } = hunter.species;
  const spot = new THREE.Vector3();
  const grips = [new THREE.Vector3(), new THREE.Vector3()] as const;
  const hands = ["foreL", "foreR"] as const;

  yield* duel.approach({ stop: 2 * unit, turn: Math.PI, low: 0.25, haste: 2 });
  yield* duel.play(0.45, (t) => {
    act.gape = 0.95 * ease(t * 2);
    act.snarl = 1;
    act.nod = 0.3 * Math.sin(Math.PI * t);
    act.low = lerp(0.25, 0.8, ease(t));
  });
  for (const [i, sign] of [-1, 1].entries())
    prey
      .at("chest", grips[i as 0 | 1])
      .addScaledVector(side, sign * 0.12 * preyUnit)
      .addScaledVector(UP, 0.1 * preyUnit);
  const end = there.clone().addScaledVector(way, -0.72 * unit);
  yield* leap(duel, { end, seconds: 0.34, height: 0.3 * unit, lands: 0, grips });
  prey.say("scream");
  duel.fell(spot.copy(way).multiplyScalar(0.8).setY(-2), 0.8);

  const carried = new THREE.Vector3();
  const belly = new THREE.Vector3();
  const grab = (x: number, y: number) => {
    hunter.toWorld(x * size, y * size, 0, carried);
    limp.hold("chest", carried);
    limp.hold(
      "neck",
      spot
        .copy(carried)
        .addScaledVector(side, 0.23 * preyUnit)
        .setY(carried.y),
    );
    belly.copy(carried);
    for (const [i, name] of hands.entries()) {
      act.paws[name].at
        .copy(belly)
        .addScaledVector(side, (i === 0 ? -0.16 : 0.2) * preyUnit)
        .addScaledVector(way, -0.05 * unit);
      act.paws[name].weight = 1;
      act.paws[name].curl = 0.55;
    }
  };
  yield* duel.play(
    0.4,
    (t) => {
      const up = ease(t);
      act.pitch = lerp(0, 0.62, up);
      act.low = lerp(0.4, 0.7, up);
      act.gape = lerp(0.8, 1, up);
      grab(lerp(0.95, 0.82, up), lerp(0.24, 0.92, up));
    },
    () => 1,
  );
  for (const deep of [0, 1]) {
    yield* duel.play(
      0.24,
      (t) => {
        grab(0.82, 0.92);
        act.aim.lerpVectors(limp.point("chest"), limp.point("neck"), 0.6);
        act.reach = 0.9 * ease(t * 1.4);
        act.gape = lerp(1, 0.28, between(0.5, 1, t));
      },
      () => 0.9 - deep * 0.4,
    );
    hunter.mouth(jaws);
    duel.stain(prey, "neck1", 0, 0.16 + deep * 0.07);
    duel.stain(hunter, "head", 0, 0.12 + deep * 0.03);
    duel.wound("bite", jaws, 100, 2, spot.copy(way).setY(1), 1);
    yield* duel.play(
      0.5,
      (t, dt) => {
        grab(0.82, 0.92 + 0.03 * Math.sin(t * 30));
        const tug = Math.sin(t * 26);
        act.aim
          .lerpVectors(limp.point("chest"), limp.point("neck"), 0.6)
          .addScaledVector(side, tug * 0.07 * unit)
          .addScaledVector(way, -0.12 * unit * between(0.4, 1, t));
        act.whip = tug * 0.3;
        act.gape = lerp(0.28, 0.9, between(0.75, 1, t));
        duel.drip(dt, 30, hunter.mouth(jaws), 3, 1.1, spot.set(0, 0.2, 0), 1);
      },
      (t) => (deep ? 0.35 * (1 - t) : 0.7),
    );
  }

  let thrown = false;
  yield* duel.play(0.62, (t) => {
    const wind = between(0, 0.45, t);
    const down = between(0.46, 0.76, t);
    act.reach = 0.9 * (1 - ease(t * 3));
    act.whip = 0;
    act.gape = 0.9;
    act.pitch = lerp(0.62, 0.85, wind) * (1 - down) + 0.02;
    act.low = lerp(0.7, 0.35, wind) + 0.35 * down;
    if (t < 0.74)
      grab(lerp(lerp(0.82, 0.7, wind), 1.05, down), lerp(lerp(0.92, 1.35, wind), 0.2, down));
    else if (!thrown) {
      thrown = true;
      limp.hold("chest", null);
      limp.hold("neck", null);
      for (const name of ["chest", "neck", "mid", "skull"] as const)
        limp.shove(name, way.x * 1.6, -1.5, way.z * 1.6);
      duel.spurt(limp.point("chest"), 60, 1.7, UP, 1.2);
      clash.board.step(limp.point("chest").x, limp.point("chest").z, 0.4 * unit, 1);
    }
  });
  yield* duel.play(0.7, (t) => {
    const show = Math.sin(Math.PI * t);
    act.nod = 0.45 * show;
    act.gape = 0.95 * (1 - between(0.7, 1, t));
    act.pitch = 0.05 + 0.1 * show;
    for (const name of hands) act.paws[name].weight = 1 - ease(t * 2.5);
  });
  yield* duel.finish(0.7);
}
