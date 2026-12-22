import * as THREE from "three/webgpu";
import { between, clamp, ease, lerp } from "../animals/blend.ts";
import { UP, createDuel, leap } from "./duel.ts";
import type { Clash, Script } from "./scene.ts";

const JAW = { ahead: 1.6, above: 0.16 };

export function* clinch(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, side, there, jaws } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const spot = new THREE.Vector3();
  const nape = new THREE.Vector3();
  const grips = [new THREE.Vector3(), new THREE.Vector3()] as const;
  const flank = way.x * there.z - way.z * there.x > 0 ? 1 : -1;

  yield* duel.approach({ stop: 2.1 * unit, turn: flank * 1.75, low: 0.6 });
  yield* duel.play(0.55, (t) => {
    act.low = lerp(0.6, 1, ease(t));
    act.wiggle = Math.sin(Math.PI * t);
    act.snarl = ease(t) * 0.7;
  });

  const ahead = prey.toWorld(1, 0, 0, new THREE.Vector3()).sub(there).setY(0).normalize();
  const righty = Math.sign(ahead.dot(side)) || 1;
  const bite = () => prey.at("neck1", nape).addScaledVector(UP, 0.15 * preyUnit);
  const hold = () => {
    prey.at("spine2", grips[righty > 0 ? 0 : 1]).addScaledVector(UP, 0.1 * preyUnit);
    prey.at("chest", grips[righty > 0 ? 1 : 0]).addScaledVector(UP, 0.12 * preyUnit);
  };
  bite();
  hold();
  const hips = 0.9 * unit;
  const rear = clamp(
    Math.asin(clamp((nape.y - hips) / (JAW.ahead * unit), -0.5, 0.8)) + 0.2,
    0.28,
    0.85,
  );
  const reach = Math.cos(rear) * JAW.ahead * unit - Math.sin(rear) * JAW.above * unit - 0.5 * unit;
  const end = nape.clone().addScaledVector(way, -reach * 0.92);
  yield* leap(duel, { end, seconds: 0.4, height: 0.22 * unit, lands: rear, grips });

  const strike = function* (deep: number): Script {
    yield* duel.play(0.2, (t, dt) => {
      struggle(1, dt);
      act.reach = lerp(act.reach, 0.9, ease(t));
      act.gape = lerp(0.95, 0.3, between(0.55, 1, t));
    });
    hunter.mouth(jaws);
    duel.stain(prey, "neck1", 0, 0.09 + deep * 0.05);
    duel.stain(hunter, "head", 0, 0.1 + deep * 0.03);
    duel.wound("bite", jaws, 90, 1.9, spot.copy(way).multiplyScalar(-0.5).setY(0.9), 0.95);
  };
  let clock = 0;
  const struggle = (force: number, dt: number) => {
    clock += dt;
    const buck = Math.sin(clock * 9) * force;
    prey.act.lean = righty * (0.1 + 0.07 * Math.sin(clock * 6.1)) * force;
    prey.act.pitch = 0.07 * buck;
    prey.act.nod = 0.35 * Math.sin(clock * 7.3 + 1) * force;
    prey.act.turn = 0.4 * Math.sin(clock * 4.7) * force;
    prey.act.gape = 0.8;
    bite();
    hold();
    act.aim.lerp(nape, act.reach > 0.2 ? 1 - Math.exp(-dt * 42) : 1);
    act.pitch = rear + 0.05 * buck;
    act.low = 0.15;
    for (const [i, name] of (["foreL", "foreR"] as const).entries()) {
      act.paws[name].at.copy(grips[i as 0 | 1]);
      act.paws[name].weight = 1;
    }
  };
  bite();
  act.aim.copy(nape);
  yield* strike(0);
  yield* duel.play(0.75, (t, dt) => {
    struggle(1, dt);
    act.whip = Math.sin(t * 19) * 0.25;
    duel.drip(dt, 18, hunter.mouth(jaws), 2, 0.7, spot.set(0, -0.3, 0), 0.6);
  });
  yield* duel.play(0.2, (t, dt) => {
    struggle(1, dt);
    act.whip = 0;
    act.reach = lerp(0.9, 0.55, ease(t));
    act.gape = lerp(0.3, 1, ease(t));
  });
  yield* strike(1);
  yield* duel.play(0.7, (t, dt) => {
    struggle(1 - 0.6 * t, dt);
    prey.act.low = ease(t) * 0.9;
    prey.act.lean = lerp(prey.act.lean, 0.45 * righty, ease(t));
    duel.drip(dt, 30, hunter.mouth(jaws), 2, 0.9, spot.set(0, -0.2, 0), 0.8);
  });

  const heavy = Math.min(1.6, preyUnit / unit);
  duel.fell(spot.copy(way).multiplyScalar(1.9).setY(-0.6), 1);
  const down = new THREE.Vector3();
  const root = hunter.spot(new THREE.Vector3());
  const nearer = root.clone();
  const throat = new THREE.Vector3();
  yield* duel.play(
    0.75,
    (t, dt) => {
      const settle = ease(t);
      throat.lerpVectors(limp.point("neck"), limp.point("skull"), 0.3);
      act.aim.lerp(throat, 1 - Math.exp(-dt * 18));
      act.pitch = lerp(rear, -0.06, settle);
      act.low = lerp(0.15, 0.85, settle);
      act.gape = 0.34;
      nearer.copy(throat).addScaledVector(way, -1.05 * unit);
      hunter.drive(
        lerp(root.x, nearer.x, settle * 0.8),
        lerp(root.z, nearer.z, settle * 0.8),
        duel.facing,
      );
      for (const [i, name] of (["foreL", "foreR"] as const).entries()) {
        const paw = act.paws[name];
        down
          .copy(limp.point(i === (righty > 0 ? 0 : 1) ? "mid" : "chest"))
          .addScaledVector(UP, 0.17 * preyUnit);
        paw.at.lerp(down, 1 - Math.exp(-dt * 20));
        paw.weight = 1;
      }
    },
    (t) => 0.5 * (1 - t * 0.5),
  );
  clash.board.step(limp.point("mid").x, limp.point("mid").z, 0.5 * preyUnit, 1);
  hunter.plant();

  yield* duel.play(
    1.1 + 0.25 * heavy,
    (t, dt) => {
      const shaking = Math.sin(Math.PI * between(0.05, 0.85, t));
      throat.lerpVectors(limp.point("neck"), limp.point("skull"), 0.3);
      act.aim.copy(throat).addScaledVector(side, Math.sin(t * 24) * 0.07 * unit * shaking);
      act.whip = Math.cos(t * 24) * 0.22 * shaking;
      act.gape = 0.32;
      duel.drip(dt, 27 * shaking, hunter.mouth(jaws), 3, 1, spot.set(0, 0.3, 0), 0.9);
      duel.stain(prey, "neck1", 0, lerp(0.14, 0.18, t));
      duel.stain(hunter, "head", 0, lerp(0.13, 0.16, t));
    },
    (t) => 0.45 * (1 - between(0, 0.8, t)),
  );
  const lift = act.aim.clone();
  yield* duel.play(0.5, (t) => {
    act.aim.copy(lift).addScaledVector(UP, ease(t) * 0.5 * unit);
    act.reach = 0.9 * (1 - ease(t));
    act.whip = 0;
    act.gape = lerp(0.32, 0.6, Math.sin(Math.PI * t));
    act.low = 0.85 * (1 - ease(t));
    for (const name of ["foreL", "foreR"] as const) act.paws[name].weight = 1 - ease(t * 1.4);
  });
  yield* duel.finish(0.6);
}
