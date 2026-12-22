import * as THREE from "three/webgpu";
import { between, clamp, ease, lerp, turnBetween } from "../animals/blend.ts";
import { FLIGHT, UP, createDuel, grip, leap, stalk } from "./duel.ts";
import type { Clash, Script } from "./scene.ts";

const ARMS = ["foreL", "foreR"] as const;
const SHOULDER = 0.95;
const REACH = 0.82;
const BESIDE = 0.1;
const HUG = 1.45;
const LEAST = 0.2;
const HUNCH = 0.6;
const DROP = 0.2;
const MOST = 0.8;

export function* clinch(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, there, jaws } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const { size, scale } = hunter.species;
  const spot = new THREE.Vector3();
  const flank = way.x * there.z - way.z * there.x > 0 ? 1 : -1;

  yield* stalk(duel, { stop: 2.1 * unit, turn: flank * 1.6, low: 0.6, lands: 1.2 * unit });

  const { fore, hind, arm } = duel.build(hunter);
  const ahead = new THREE.Vector3();
  const back = grip();
  const nape = grip();
  const grips = [grip(), grip()] as const;
  const shoulders = new THREE.Vector3();
  const other = new THREE.Vector3();
  prey.toWorld(1, 0, 0, ahead).sub(prey.spot(other)).setY(0).normalize();
  const facingPrey = Math.atan2(-ahead.z, ahead.x);
  const far = Math.sign(-way.x * ahead.z + way.z * ahead.x) || 1;
  const leading = -far;
  prey.touch("trunk", 0.9, 0, back);
  const wide = prey.species.bulk.trunk[2] * prey.species.scale;
  const tall = fore.y * scale - DROP * HUNCH * unit;
  const lift = back.at.y + 0.1 * unit - tall;
  const squat = lerp(0.65, 0.25, between(0.6, 1, back.at.y / (fore.y * scale)));
  const rear = clamp(Math.asin(clamp(lift / (SHOULDER * unit), 0, 0.72)), LEAST, MOST);
  const shoulderAhead =
    (hind.x + (fore.x - hind.x) * Math.cos(rear) - (fore.y - hind.y) * Math.sin(rear)) * scale;
  const close = wide * 0.9 + BESIDE * unit;

  const wrap = [0, 0];
  const plan = () => {
    prey.touch("trunk", 0.9, 0, back);
    shoulders
      .copy(back.at)
      .addScaledVector(way, -close)
      .setY(
        hind.y * scale +
          (fore.y - hind.y) * scale * Math.cos(rear) +
          SHOULDER * unit * Math.sin(rear),
      );
    for (const [i, share] of [0, 1].entries()) {
      wrap[i] = -HUG;
      for (let around = HUG; around > -HUG; around -= 0.1) {
        prey.touch(share ? "neck" : "trunk", share ? 0.12 : 0.5, around * far, back);
        if (back.at.distanceTo(shoulders) > REACH * arm) continue;
        wrap[i] = around;
        break;
      }
    }
  };
  plan();

  let clock = 0;
  let turned = 0;
  let slide = 0;
  let onto = 0;
  const grasp = (loose = 0) => {
    for (const i of ARMS.keys()) {
      const front = (i === 0 ? -1 : 1) === leading;
      const hold = grips[i as 0 | 1];
      const around = lerp(wrap[front ? 1 : 0] ?? 0, -1.1, onto) * far;
      prey.touch(front ? "neck" : "trunk", front ? 0.12 : 0.5 + 0.2 * onto, around, hold);
      if (loose > 0) hold.at.addScaledVector(UP, loose);
    }
  };
  const wield = (weight = 1) => {
    grasp();
    for (const [i, name] of ARMS.entries()) {
      const paw = act.paws[name];
      paw.at.copy(grips[i as 0 | 1].at);
      paw.normal.copy(grips[i as 0 | 1].normal);
      paw.weight = weight;
      paw.curl = 0.1;
    }
  };
  const bite = () => prey.touch("neck", 0.42, -0.5 * far, nape);
  grasp();
  bite();

  const end = there.clone().addScaledVector(way, -close - shoulderAhead);
  yield* leap(duel, { end, seconds: FLIGHT, height: 0.2 * unit, lands: rear, grips });

  const heavy = preyUnit / unit;
  const hung = hunter.spot(new THREE.Vector3());
  const pushed = new THREE.Vector3();
  let blow = 1;
  const struggle = (force: number, dt: number) => {
    clock += dt;
    blow *= Math.exp(-dt * 3.2);
    const buck = Math.sin(clock * 8.3) * force;
    const surge = Math.sin(clock * 3.1) * force;
    slide += (blow * 1.7 + 0.2 * surge) * (unit / (unit + preyUnit)) * dt;
    turned += (0.95 * Math.cos(clock * 2.3) + 0.4 * blow) * flank * force * dt;
    pushed
      .copy(there)
      .addScaledVector(way, slide * unit)
      .addScaledVector(ahead, 0.24 * preyUnit * Math.sin(clock * 2.6) * force);
    prey.drive(pushed.x, pushed.z, facingPrey + turned);
    prey.act.lean = far * (0.1 * blow + 0.09 * Math.sin(clock * 5.1) * force);
    prey.act.pitch = 0.09 * buck;
    prey.act.nod = 0.4 * Math.sin(clock * 6.3 + 1) * force;
    prey.act.turn = 0.45 * Math.sin(clock * 4.1) * force;
    prey.act.low = squat + 0.25 * blow;
    prey.act.gape = 0.8;
    follow(dt);
  };
  const follow = (dt: number) => {
    prey.touch("trunk", 0.9, (-Math.PI / 2) * far, back);
    hunter.at("humerus_L", shoulders).add(hunter.at("humerus_R", other)).multiplyScalar(0.5);
    hunter.spot(spot);
    const heading = facingPrey + turned * 0.7 - turnBetween(duel.facing, facingPrey);
    const gap = back.at.sub(shoulders).setY(0);
    const pull = 1 - Math.exp(-dt * 14);
    const inward = other.set(Math.cos(heading), 0, -Math.sin(heading));
    gap.addScaledVector(inward, -BESIDE * unit);
    hung.set(spot.x + gap.x * pull, 0, spot.z + gap.z * pull);
    hunter.drive(hung.x, hung.z, heading);
    wield();
    bite();
    act.aim.lerp(nape.at, act.reach > 0.2 ? 1 - Math.exp(-dt * 40) : 1);
    act.pitch = rear + 0.05 * Math.sin(clock * 8.3 + 0.6);
    act.low = HUNCH;
  };
  const strike = function* (deep: number): Script {
    yield* duel.play(0.22, (t, dt) => {
      struggle(1, dt);
      act.reach = lerp(act.reach, 0.92, ease(t));
      act.gape = lerp(0.95, 0.3, between(0.55, 1, t));
    });
    hunter.mouth(jaws);
    duel.stain(prey, "neck1", 0, 0.09 + deep * 0.05);
    duel.smear(0.1 + deep * 0.03);
    duel.wound("bite", jaws, 90, 1.9, spot.copy(way).multiplyScalar(-0.5).setY(0.9), 0.95);
  };
  act.aim.copy(nape.at);
  yield* duel.play(0.3, (_, dt) => {
    struggle(1, dt);
    act.gape = 0.9;
  });
  yield* strike(0);
  yield* duel.play(0.8, (t, dt) => {
    struggle(1, dt);
    act.whip = Math.sin(t * 19) * 0.2;
    duel.drip(dt, 18, hunter.mouth(jaws), 2, 0.7, spot.set(0, -0.3, 0), 0.6);
  });
  yield* duel.play(0.22, (t, dt) => {
    struggle(1, dt);
    act.whip = 0;
    act.reach = lerp(0.92, 0.5, ease(t));
    act.gape = lerp(0.3, 1, ease(t));
  });
  yield* strike(1);
  yield* duel.play(0.7, (t, dt) => {
    struggle(1 - 0.6 * t, dt);
    prey.act.low = lerp(squat, 0.95, ease(t));
    prey.act.lean = lerp(prey.act.lean, 0.4 * far, ease(t));
    act.pitch = lerp(act.pitch, rear * 0.8, ease(t));
    duel.drip(dt, 30, hunter.mouth(jaws), 2, 0.9, spot.set(0, -0.2, 0), 0.8);
  });

  prey.spot(there);
  duel.fell(spot.copy(way).multiplyScalar(1.7).setY(-0.6), 1);
  const throat = new THREE.Vector3();
  const heading = duel.facing;
  const stoop = act.pitch;
  const from = hunter.spot(new THREE.Vector3());
  const over = new THREE.Vector3();
  const turn = turnBetween(heading, hunter.animal.group.rotation.y);
  const press = (dt: number) => {
    grasp();
    for (const [i, name] of ARMS.entries()) {
      const paw = act.paws[name];
      const front = (i === 0 ? -1 : 1) === leading;
      const hold = grips[i as 0 | 1];
      if (front) {
        hunter.toWorld(0.82 * size, 0, (i === 0 ? -0.24 : 0.24) * size, hold.at);
        hold.at.y = clash.board.heightAt(hold.at.x, hold.at.z);
        hold.normal.copy(UP);
      }
      const soon = 1 - Math.exp(-dt * (front ? 9 : 16));
      paw.at.lerp(hold.at, soon);
      paw.normal.lerp(hold.normal, soon).normalize();
      paw.weight = 1;
      paw.curl = 0;
    }
  };
  yield* duel.play(
    0.8,
    (t, dt) => {
      const settle = ease(t);
      onto = ease(t * 1.3);
      throat.lerpVectors(limp.point("neck"), limp.point("skull"), 0.35);
      act.aim.lerp(throat, 1 - Math.exp(-dt * 18));
      act.pitch = lerp(stoop, -0.08, settle);
      act.low = lerp(HUNCH, 0.95, settle);
      act.gape = 0.34;
      over.copy(throat).addScaledVector(way, -1.08 * unit);
      hunter.drive(
        lerp(from.x, over.x, settle),
        lerp(from.z, over.z, settle),
        heading + turn * (1 - settle),
      );
      press(dt);
    },
    (t) => 0.5 * (1 - t * 0.5),
  );
  clash.board.step(limp.point("mid").x, limp.point("mid").z, 0.5 * preyUnit, 1);
  hunter.spot(over);

  yield* duel.play(
    1.2 + 0.25 * Math.min(1.6, heavy),
    (t, dt) => {
      const pulling = Math.sin(Math.PI * between(0.05, 0.85, t));
      const tug = Math.sin(t * 17);
      throat.lerpVectors(limp.point("neck"), limp.point("skull"), 0.35);
      act.aim.copy(throat).addScaledVector(duel.side, tug * 0.06 * unit * pulling);
      act.whip = Math.cos(t * 17) * 0.18 * pulling;
      act.gape = 0.32;
      hunter.drive(
        over.x - way.x * 0.07 * unit * pulling * (1 + tug),
        over.z - way.z * 0.07 * unit * pulling * (1 + tug),
        heading,
      );
      press(dt);
      duel.drip(dt, 27 * pulling, hunter.mouth(jaws), 3, 1, spot.set(0, 0.3, 0), 0.9);
      duel.stain(prey, "neck1", 0, lerp(0.14, 0.18, t));
      duel.smear(lerp(0.13, 0.16, t));
    },
    (t) => 0.45 * (1 - between(0, 0.8, t)),
  );
  const raised = act.aim.clone();
  yield* duel.play(0.6, (t) => {
    act.aim.copy(raised).addScaledVector(UP, ease(t) * 0.5 * unit);
    act.reach = 0.92 * (1 - ease(t));
    act.whip = 0;
    act.gape = lerp(0.32, 0.6, Math.sin(Math.PI * t));
    act.low = 0.95 * (1 - ease(t));
    act.pitch = -0.08 * (1 - ease(t));
    for (const name of ARMS)
      act.paws[name].weight = t < 0.25 ? 1 : 0.97 * (1 - between(0.25, 0.8, t));
  });
  yield* duel.finish(0.6);
}
