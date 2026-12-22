import * as THREE from "three/webgpu";
import { GRAVITY } from "../animals/limp.ts";
import { between, ease, lerp } from "../animals/blend.ts";
import { type Clash, type Script, headingTo, over, until, wounded } from "./scene.ts";

const REACH = 2;
const LANDING = 1.24;
const DIVE = -0.35;
const ASTRIDE = 0.14;
const GIRTH = 0.18;

export function* pounce(clash: Clash): Script {
  const { hunter, prey, square, board, blood } = clash;
  const { act, species } = hunter;
  const { size } = species;
  const unit = species.scale * size;
  const preyUnit = prey.species.scale * prey.species.size;
  const here = new THREE.Vector3();
  const there = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const side = new THREE.Vector3();
  const way = new THREE.Vector3();
  hunter.spot(here);
  prey.spot(there);
  const facing = headingTo(here, there);
  const far = Math.hypot(there.x - here.x, there.z - here.z);
  const start = Math.min(far, REACH * unit);
  way.set(Math.cos(facing), 0, -Math.sin(facing));
  side.set(-way.z, 0, way.x);

  hunter.rise();
  prey.rise();
  hunter.watch(
    prey.limp
      .point("skull")
      .copy(there)
      .setY(there.y + 0.5 * preyUnit),
  );
  prey.walkTo(there.x, there.z, facing + Math.PI);
  hunter.walkTo(there.x - way.x * start, there.z - way.z * start, facing, far > start ? 1.1 : 1.9);
  const dread = (t: number) => {
    prey.act.arch = ease(t) * 0.75;
    prey.act.low = ease(t) * 0.25;
    prey.act.tail = ease(t);
    prey.act.gape = between(0.3, 0.7, t) * 0.75;
    prey.act.snarl = ease(t);
  };
  const eyes = new THREE.Vector3();
  prey.watch(eyes);
  prey.say("alarm");
  let fear = 0;
  yield* until(
    (dt) => {
      fear = Math.min(1, fear + dt * 1.2);
      dread(fear);
      hunter.mouth(eyes);
      act.low += (0.55 - act.low) * (1 - Math.exp(-dt * 2.4));
      return !hunter.isWalking();
    },
    9 + (3 * far) / (species.gait.pace * unit),
  );

  yield* over(0.62, (t) => {
    dread(Math.max(fear, t));
    act.low = lerp(0.55, 1, ease(t));
    act.wiggle = Math.sin(Math.PI * t);
    act.snarl = ease(t) * 0.7;
  });

  hunter.say("threat");
  hunter.spot(here);
  const end = there.clone().addScaledVector(way, -LANDING * unit);
  const paws = [
    ["foreL", -1],
    ["foreR", 1],
  ] as const;
  const hinds = [
    ["hindL", -1],
    ["hindR", 1],
  ] as const;
  yield* over(0.42, (t) => {
    const go = lerp(t, ease(t), 0.35);
    act.air = 4 * t * (1 - t) * 0.3 * unit;
    hunter.drive(lerp(here.x, end.x, go), lerp(here.z, end.z, go), facing);
    act.low = lerp(1, 0.55, ease(t * 1.6));
    act.pitch = lerp(0.42, -0.16, ease(t)) * between(0, 0.18, t);
    act.wiggle = 0;
    act.gape = between(0.3, 0.9, t) * 0.8;
    act.snarl = 1;
    for (const [name, sign] of paws) {
      const paw = act.paws[name];
      hunter.toWorld(0.98 * size, 0.62 * size, sign * 0.17 * size, paw.at);
      spot
        .copy(there)
        .addScaledVector(side, sign * ASTRIDE * unit)
        .setY(there.y + 0.42 * preyUnit);
      paw.at.lerp(spot, between(0.5, 1, t));
      paw.weight = between(0, 0.22, t);
      paw.curl = 0.25 * (1 - t);
    }
    for (const [name, sign] of hinds) {
      const paw = act.paws[name];
      hunter.toWorld(
        lerp(-1.02, -0.42, between(0.45, 1, t)) * size,
        0.16 * (1 - t) * size,
        sign * 0.15 * size,
        paw.at,
      );
      paw.at.y = Math.max(paw.at.y, board.heightAt(paw.at.x, paw.at.z));
      paw.weight = between(0.28, 0.42, t);
      paw.curl = Math.sin(Math.PI * t) * 0.7;
    }
  });

  const clasp = (at: THREE.Vector3, sign: number) => {
    const rise = (GIRTH * preyUnit) ** 2 - (ASTRIDE * unit) ** 2;
    at.addScaledVector(side, sign * ASTRIDE * unit);
    at.y += Math.sqrt(Math.max(0, rise));
  };
  hunter.plant();
  for (const [name] of hinds) act.paws[name].weight = act.paws[name].curl = 0;
  prey.say("scream");
  prey.drop();
  const { limp } = prey;
  for (const name of ["chest", "neck", "mid", "skull"] as const)
    limp.shove(name, way.x * 2.2, -3.4, way.z * 2.2);
  board.step(there.x, there.z, 0.4 * unit, 1);
  const pinned = limp.point("chest").clone();
  const down = board.heightAt(there.x, there.z) + 0.17 * preyUnit;
  const throat = new THREE.Vector3();
  act.aim.copy(limp.point("neck"));
  yield* over(0.62, (t, dt) => {
    act.air = 0;
    act.pitch = -0.16 * (1 - ease(t * 2));
    act.low = 0.55 + 0.4 * between(0, 0.3, t);
    pinned.y += (down - pinned.y) * (1 - Math.exp(-dt * 26));
    limp.hold("chest", pinned);
    limp.update(dt, 1 - t * 0.35);
    for (const [name, sign] of paws)
      clasp(
        act.paws[name].at.lerpVectors(limp.point("chest"), limp.point("mid"), sign * 0.3),
        sign,
      );
    throat.lerpVectors(limp.point("neck"), limp.point("skull"), 0.35);
    act.aim.lerp(throat, 1 - Math.exp(-dt * 16));
    act.reach = between(0.12, 0.85, t);
    act.dive = DIVE * act.reach;
    act.gape = lerp(0.8, 1, ease(t * 3));
  });

  const wound = prey.animal.wear.stains[0];
  const chops = hunter.animal.wear.stains[0];
  const [mx, my, mz] = species.mouth;
  const head = hunter.animal.restOf("head");
  chops.set(head.x + mx * 1.16, head.y + my * 0.95, head.z + mz, 0.01);
  const neck = prey.animal.restOf("neck2");
  wound.set(neck.x, neck.y, neck.z, 0.01);
  const jaws = new THREE.Vector3();
  const spurt = (count: number, speed: number, towards: THREE.Vector3, spread = 0.7) => {
    blood.spray({ at: jaws, towards, speed, spread, count, size: 0.0056 * unit });
  };
  spot.set(0, 0.9, 0).addScaledVector(way, 0.4);
  hunter.mouth(jaws);
  spurt(190, 2.3, spot, 0.95);
  wounded(clash, "bite", jaws);
  yield* over(0.26, (t, dt) => {
    act.gape = lerp(1, 0.34, ease(t * 1.8));
    limp.hold("chest", pinned);
    hunter.mouth(jaws);
    limp.hold("neck", jaws.lerp(limp.point("neck"), 1 - ease(t)));
    limp.update(dt, 0.65 * (1 - t));
    wound.w = 0.17 * prey.species.size * ease(t);
    chops.w = 0.11 * species.size * ease(t);
  });
  limp.hold("chest", null);

  const low = act.aim.clone();
  const high = hunter.toWorld(1.16 * size, 0.86 * size, 0, new THREE.Vector3());
  yield* over(1.5, (t, dt) => {
    const up = between(0, 0.3, t);
    const shaking = between(0.26, 0.4, t) * (1 - between(0.82, 0.96, t));
    const beat = t * 1.5 * Math.PI * 2 * 3.7;
    act.low = lerp(0.95, 0.12, up);
    act.aim
      .lerpVectors(low, high, up)
      .addScaledVector(side, Math.sin(beat) * 0.2 * unit * shaking)
      .add(spot.set(0, Math.cos(beat * 2) * 0.03 * unit * shaking, 0));
    act.dive = lerp(DIVE, 0.05, up);
    act.whip = Math.cos(beat) * 0.42 * shaking;
    act.roll = Math.sin(beat) * 0.4 * shaking;
    for (const [name] of paws) act.paws[name].weight = 1 - between(0, 0.22, t);
    hunter.mouth(jaws);
    limp.hold("neck", jaws);
    limp.update(dt, 0.4 * (1 - between(0, 0.45, t)));
    if (shaking > 0.4 && Math.abs(Math.sin(beat)) > 0.86) {
      spot
        .copy(side)
        .multiplyScalar(Math.sign(Math.sin(beat)))
        .setY(0.35);
      spurt(Math.round(1080 * dt), 2.6, spot, 0.5);
    } else if (Math.random() < dt * 40) spurt(1, 0.4, spot.set(0, -0.4, 0), 0.4);
    wound.w = lerp(0.17, 0.24, t) * prey.species.size;
    chops.w = lerp(0.11, 0.145, t) * species.size;
  });

  const corner = cornerPast(square, way, side);
  const back = hunter.toWorld(
    0.98 * size,
    0.72 * size,
    -corner.lean * 0.4 * size,
    new THREE.Vector3(),
  );
  const flung = hunter.toWorld(
    1.1 * size,
    0.8 * size,
    corner.lean * 0.46 * size,
    new THREE.Vector3(),
  );
  let holding = true;
  yield* over(0.72, (t, dt) => {
    const wind = ease(t / 0.45);
    const swing = between(0.45, 0.8, t);
    act.aim.lerpVectors(high, back, wind).lerp(flung, swing);
    act.whip = corner.lean * lerp(0.35 * wind, -0.55, swing);
    act.low = lerp(0.12, 0.3, wind);
    act.gape = lerp(0.34, 0.85, between(0.62, 0.74, t));
    hunter.mouth(jaws);
    if (t < 0.68) limp.hold("neck", jaws);
    else if (holding) {
      holding = false;
      limp.hold("neck", null);
      const drop = jaws.y - board.heightAt(corner.x, corner.z);
      const time = 0.42;
      limp.launch(
        spot.set(
          (corner.x - jaws.x) / time,
          (GRAVITY * time) / 2 - drop / time,
          (corner.z - jaws.z) / time,
        ),
      );
      spot.copy(side).multiplyScalar(corner.lean).setY(0.4);
      spurt(40, 2.4, spot, 0.5);
    }
    limp.update(dt, 0);
  });
  const rest = act.aim.clone();
  yield* over(0.7, (t, dt) => {
    limp.update(dt, 0);
    act.reach = 1 - ease(t);
    act.aim.copy(rest);
    act.gape = 0.85 * (1 - ease(t * 1.4));
    act.snarl = 1 - ease(t);
    act.low = 0.3 * (1 - ease(t));
    act.whip = -0.55 * corner.lean * (1 - ease(t));
  });
  hunter.release();
  hunter.walkTo(square.x, square.z, facing, 0.8);
  yield* over(1.4, (_, dt) => {
    limp.update(dt, 0);
  });
}

function cornerPast(
  { x, z }: { x: number; z: number },
  way: THREE.Vector3,
  side: THREE.Vector3,
): { x: number; z: number; lean: number } {
  let best = { x, z, lean: 1 };
  let score = -Infinity;
  for (const dx of [-0.92, 0.92]) {
    for (const dz of [-0.92, 0.92]) {
      const aside = side.x * dx + side.z * dz;
      const good = Math.abs(aside) + 0.6 * (way.x * dx + way.z * dz);
      if (good <= score) continue;
      score = good;
      best = { x: x + dx, z: z + dz, lean: Math.sign(aside) || 1 };
    }
  }
  return best;
}
