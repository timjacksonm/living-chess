import * as THREE from "three/webgpu";
import { between, ease, lerp, turnBetween } from "../animals/blend.ts";
import { GRAVITY } from "../animals/limp.ts";
import { UP, createDuel } from "./duel.ts";
import { type Clash, type Script, until } from "./scene.ts";

export function* trample(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, side, here, there } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const { size } = hunter.species;
  const big = preyUnit > 0.5 * unit;
  const spot = new THREE.Vector3();
  const tusks = new THREE.Vector3();
  const flank = way.x * there.z - way.z * there.x > 0 ? 1 : -1;
  const reachTusks = () => hunter.toWorld(0.92 * size, 0.62 * size, 0, tusks);

  yield* duel.approach({ stop: 2.3 * unit, turn: big ? flank * 1.9 : Math.PI, haste: 1.3 });
  yield* duel.play(1.15, (t) => {
    const show = Math.sin(Math.PI * between(0, 1, t));
    act.snarl = ease(t * 3);
    act.trunk = ease(show * 1.4);
    act.nod = 0.42 * show;
    act.pitch = 0.08 * show;
    act.gape = 0.8 * show;
    act.turn = Math.sin(t * 9) * 0.16 * show;
  });

  const contact = 1.0 * unit + (big ? 0.24 : 0.1) * preyUnit;
  hunter.walkTo(there.x - way.x * 0.7 * unit, there.z - way.z * 0.7 * unit, duel.facing, 2.7);
  yield* until((dt) => {
    act.nod += (-0.55 - act.nod) * (1 - Math.exp(-dt * 5));
    act.gape += (0.25 - act.gape) * (1 - Math.exp(-dt * 5));
    act.snarl = 1;
    act.trunk += (-0.9 - act.trunk) * (1 - Math.exp(-dt * 7));
    prey.act.low = Math.min(1, prey.act.low + dt * 1.2);
    hunter.spot(here);
    return Math.hypot(here.x - there.x, here.z - there.z) < contact || !hunter.isWalking();
  }, 4);

  reachTusks();
  duel.stain(prey, "chest", 0, 0.12);
  duel.stain(hunter, "head", 0, 0.12);
  duel.wound("crack", tusks, big ? 160 : 80, 2.4, spot.copy(way).multiplyScalar(0.5).setY(1), 0.9);
  prey.act.pitch = 0;
  prey.drop();
  const landing = duel.within(there.clone().addScaledVector(way, big ? 0.5 : 0.7));
  const time = big ? 0.42 : 0.62;
  limp.launch(
    spot.set((landing.x - there.x) / time, (GRAVITY * time) / 2, (landing.z - there.z) / time),
  );
  for (const name of ["chest", "neck", "mid", "skull"] as const)
    limp.shove(name, way.x * 1.4, big ? 0.9 : 1.6, way.z * 1.4);
  yield* duel.play(
    time + 0.18,
    (t) => {
      act.nod = lerp(-0.55, 0.55, ease(t * 2.6)) * (1 - 0.6 * between(0.5, 1, t));
      act.pitch = 0.16 * Math.sin(Math.PI * between(0, 0.8, t));
      act.gape = 0.7;
      act.trunk = lerp(-0.9, 0.7, ease(t * 1.6));
      act.turn = Math.sin(Math.PI * t) * 0.25 * flank;
    },
    () => 0.8,
  );
  clash.board.step(limp.point("mid").x, limp.point("mid").z, 0.45 * preyUnit, 1);
  duel.spurt(limp.point("chest"), 30, 1.2, UP, 1);

  const body = new THREE.Vector3();
  const aim = () => body.lerpVectors(limp.point("chest"), limp.point("neck"), 0.4);
  aim();
  const stand = body
    .clone()
    .addScaledVector(
      way,
      -duel.standoff(clash.board.heightAt(body.x, body.z) + 0.25 * preyUnit, 0.2),
    )
    .addScaledVector(side, -0.2 * unit);
  hunter.walkTo(stand.x, stand.z, duel.facing, 1.7);
  yield* until((dt) => {
    limp.update(dt, 0.35);
    act.nod += (-0.15 - act.nod) * (1 - Math.exp(-dt * 4));
    act.pitch = act.turn = 0;
    act.gape *= Math.exp(-dt * 1.8);
    act.trunk += (-0.5 - act.trunk) * (1 - Math.exp(-dt * 4));
    hunter.spot(here);
    return Math.hypot(here.x - stand.x, here.z - stand.z) < 0.16 * unit || !hunter.isWalking();
  }, 2.2);

  hunter.spot(here);
  const foot = act.paws.foreR;
  const from = foot.at.clone().copy(hunter.feet[1]?.at ?? here);
  for (const [power, seconds] of [
    [0.75, 0.95],
    [1, 0.85],
  ] as const) {
    let struck = false;
    const angle = hunter.animal.group.rotation.y;
    const turn = turnBetween(angle, duel.facing);
    yield* duel.play(
      seconds,
      (t) => {
        aim();
        hunter.drive(here.x, here.z, angle + turn * ease(t * 2.2));
        const up = between(0, 0.45, t) * (1 - between(0.52, 0.66, t));
        const over = between(0.05, 0.5, t) * (1 - between(0.86, 1, t));
        spot.copy(body).setY(clash.board.heightAt(body.x, body.z) + 0.1 * preyUnit);
        foot.at.lerpVectors(from, spot, over).addScaledVector(UP, up * 0.62 * unit * power);
        foot.weight = 1;
        foot.curl = 0.5 * up;
        foot.lined = t > 0.4 && t < 0.88 ? 1 : 0;
        act.pitch = 0.24 * up * power;
        act.nod = -0.15 + 0.25 * up;
        act.lean = -0.05 * up;
        act.low = 0.2 * (over - up);
        act.trunk = lerp(-0.5, 0.45, up);
        if (struck || t < 0.64) return;
        struck = true;
        for (const name of ["chest", "neck", "mid"] as const) limp.shove(name, 0, -4, 0);
        duel.stain(prey, "chest", 0, 0.14 + 0.05 * power);
        const { x, y, z } = hunter.animal.restOf("fingers_R");
        hunter.animal.wear.stains[1].set(x, y, z, 0.12 * size);
        duel.wound("crack", body, 70, 1.9, UP, 1.2);
        clash.board.step(body.x, body.z, 0.35 * unit, 1);
      },
      (t) => (power < 1 ? 0.25 * (1 - t) : 0),
    );
  }
  yield* duel.finish(0.5);
}
