import * as THREE from "three/webgpu";
import { type Act, calm, createAct, FEELINGS, type Mood, createMood } from "./act.ts";
import type { Animal } from "./animal.ts";
import { between, clamp, ease, lerp, turnBetween } from "./blend.ts";
import { createHeavy } from "./heavy.ts";
import { type Limp, createLimp } from "./limp.ts";
import { FORE, HIND, diving, gathering } from "./gallop.ts";
import { bendLimb, createRig } from "./rig.ts";
import { FEET, type FootName, type Run, type Species } from "./species.ts";
import { createStrike } from "./strike.ts";
import { type Call, DEAF, type Ears, FOOTFALLS, type Noise, VOICES } from "../sound/noises.ts";

const ROAR = 4.6;
const BELLOW = 0.7;
const QUIETING = 0.4;
const HARD = 1;
const SETTLED = 0.3;
const LYING = 0.32;
const PAUSE = 0.02;
const THUD = 3;
const SHUFFLE = 0.4;
const LATE = 0.25;
const ASTRAY = 0.3;
const CORNER = 0.42;
const TAIL = 6;
const TRUMPET = [0.62, 0.62, 0.55, 0.4, 0.2, 0, -0.2, -0.25];
const COIL = [0.05, 0.15, 0.35, 0.55, 0.7, 0.8, 0.8, 0.7];
const HEAVY = 0.7;
const GATHER = 0.2;
const COCKED = 0.12;
const FARTHER = 0.2;
const INTO_TURN = 0.22;
const DIVE = 0.09;
const STRETCHED = 0.3;
const STREAMING = 0.7;
const SINK = 0.085;
const SINKING = 45;
const RISING = 0.7;
const CLEARANCE = 0.14;
const AIMING = 16;
const PUSH_OFF = 1.4;
const HELD = 0.98;
const SWIVEL = 0.6;
const SCRAMBLE = 1.8;
const SLACK = 0.048;
const STAGGER = 0.12;
const LEAD = 0.14;
const BACKING = 0.75;
const BACK_UP = 3.3;
const STRETCH = [
  ["neck2", 0.7],
  ["neck1", 0.7],
  ["chest", 0.16],
] as const;

const wrap = (x: number) => x - Math.floor(x);

interface Foot {
  name: FootName;
  side: "L" | "R";
  hind: boolean;
  home: THREE.Vector3;
  planted: THREE.Vector3;
  from: THREE.Vector3;
  at: THREE.Vector3;
  heading: number;
  fromHeading: number;
  lifted: boolean;
  lift: number;
  shuffle: number;
  began: number;
  held: boolean;
  free: number;
  fold: number;
  reach: number;
}

export type Part = "trunk" | "neck";
export interface Touch {
  at: THREE.Vector3;
  normal: THREE.Vector3;
}
const PARTS = {
  trunk: ["hips", "chest", "spine2"],
  neck: ["chest", "head", "neck2"],
} as const;

export interface Temper {
  crouch: number;
  headDrop: number;
  phase: number;
  voice: number;
}

export interface Beast {
  animal: Animal;
  species: Species;
  act: Act;
  mood: Mood;
  limp: Limp;
  feet: readonly { at: THREE.Vector3; lifted: boolean }[];
  put: (x: number, z: number, heading: number, sitting: boolean) => void;
  walkTo: (
    x: number,
    z: number,
    heading?: number,
    hurry?: number,
    route?: readonly { x: number; z: number }[],
  ) => void;
  hasten: (hurry: number) => void;
  drive: (x: number, z: number, heading: number) => void;
  release: () => void;
  rise: () => void;
  stand: (upright: boolean) => void;
  sit: () => void;
  drop: () => void;
  spot: (out: THREE.Vector3) => THREE.Vector3;
  mouth: (out: THREE.Vector3) => THREE.Vector3;
  at: (bone: string, out: THREE.Vector3) => THREE.Vector3;
  touch: (part: Part, along: number, around: number, hold: Touch) => void;
  toWorld: (x: number, y: number, z: number, out: THREE.Vector3) => THREE.Vector3;
  roar: () => void;
  quieten: () => void;
  say: (call: Call, loud?: number) => void;
  sound: (noise: Noise, loud: number, at?: THREE.Vector3) => void;
  perk: () => void;
  watch: (target: THREE.Vector3 | null) => void;
  isBusy: () => boolean;
  isWalking: () => boolean;
  isDown: () => boolean;
  goalOr: (out: THREE.Vector3) => THREE.Vector3;
  bearing: () => number;
  update: (dt: number) => void;
}

export interface Ground {
  heightAt: (x: number, z: number) => number;
  step: (x: number, z: number, radius: number, weight: number) => void;
}

export function createBeast(
  animal: Animal,
  species: Species,
  ground: Ground,
  temper: Temper,
  ears: Ears = DEAF,
): Beast {
  const { scale, size, gait, rest: resting, agility } = species;
  const unit = scale * size;
  const shivering = 27 / size ** 0.75;
  const pace = gait.pace * unit;
  const stride = gait.stride * unit;
  const rig = createRig([...animal.bones.values()]);
  const act = createAct();
  const mood = createMood();
  const shown = createMood();
  const root = new THREE.Vector3();
  const trod = new THREE.Vector3();
  const drift = new THREE.Vector3();
  let floor = 0;
  let driven = false;
  let arrived = false;
  let limping = false;
  let steadfast = false;
  let heading = 0;
  let goal: { x: number; z: number; heading: number | null } | null = null;
  let hurry = 1;
  let route: { x: number; z: number }[] = [];
  let running = 0;
  let sprinting = 0;
  let alert = 0;
  let speed = 0;
  let gear = 1;
  const sinks = { fore: { depth: 0, needed: 0 }, hind: { depth: 0, needed: 0 } };
  let slope = 0;
  let dipped = 0;
  let tuck = 0;
  let cycle = 0;
  let lead = 0;
  let walked = false;
  let moving = 0;
  let sit = 1;
  let wantsSit = true;
  let poise = 1;
  let rested = 0;
  let clock = temper.phase * 10;
  let roaring = -1;
  let hushing = -1;
  let silence: (() => void) | undefined;
  let height = 0;
  let falling = 0;
  let waited = 0;
  let blink = 0;
  let nextBlink = 1.5;
  let earTwitch = 0;
  let nextTwitch = 2;
  let twitchSide = 1;
  let gaze: THREE.Vector3 | null = null;
  let lookYaw = 0;
  let lookPitch = 0;
  let turning = 0;
  let sway = 0;
  let swaySpeed = 0;
  let lastHeading = 0;

  const feet: Foot[] = FEET.map((name) => {
    const side = name.endsWith("L") ? "L" : "R";
    const hind = name.startsWith("hind");
    return {
      name,
      side,
      hind,
      home: rig.rest(hind ? `toes_${side}` : `fingers_${side}`).clone(),
      planted: new THREE.Vector3(),
      from: new THREE.Vector3(),
      at: new THREE.Vector3(),
      heading: 0,
      fromHeading: 0,
      lifted: false,
      lift: 0,
      shuffle: -1,
      began: gait.stance,
      held: false,
      free: 0,
      fold: 0,
      reach: 0,
    };
  });

  const measure = (a: string, b: string) => rig.rest(a).distanceTo(rig.rest(b));
  const bones = {
    humerus: measure("humerus_L", "forearm_L"),
    forearm: measure("forearm_L", "hand_L"),
    femur: measure("femur_L", "tibia_L"),
    tibia: measure("tibia_L", "foot_L"),
  };
  const legs = [rig.rest("humerus_L").y, rig.rest("femur_L").y] as const;
  const spans = new Map<string, THREE.Vector3>();
  const toward = (from: string, to: string) => {
    const known = spans.get(from);
    if (known) return known;
    const span = new THREE.Vector3().subVectors(rig.rest(to), rig.rest(from));
    spans.set(from, span);
    return span;
  };

  const tailbones = Array.from({ length: TAIL - 1 }, (_, i) =>
    toward(`tail${String(i + 1)}`, `tail${String(i + 2)}`),
  );

  const spot = new THREE.Vector3();
  const homeOf = (foot: Foot, x: number, z: number, angle: number, seated: number) => {
    const [along, spread] = (foot.hind ? resting?.hind : resting?.fore) ?? [foot.home.x, 1];
    const ahead = lerp(foot.home.x, along, seated);
    const across = foot.home.z * lerp(1, spread, seated);
    spot.set(ahead, 0, across).multiplyScalar(scale);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const px = x + spot.x * c + spot.z * s;
    const pz = z - spot.x * s + spot.z * c;
    return spot.set(px, ground.heightAt(px, pz) + act.perch, pz);
  };

  const [footfall, tread] = FOOTFALLS[species.style];
  const voice = species.voice * temper.voice;
  const lips = new THREE.Vector3();
  const say = (call: Call, loud = 1) => {
    if (limping) lips.copy(limp.point("skull"));
    else toWorld(lips.copy(rig.at("head")), lips);
    return ears.hear(VOICES[species.style][call], lips, loud, voice);
  };
  const thump = (dt: number) => {
    const mid = limp.point("mid");
    waited += dt;
    if (mid.y === height && waited < PAUSE) return;
    const speed = (mid.y - height) / Math.max(waited, 1e-3);
    height = mid.y;
    waited = 0;
    falling = Math.min(falling, speed);
    if (speed < -SETTLED) return;
    if (falling < -HARD && mid.y - ground.heightAt(mid.x, mid.z) < LYING * unit) {
      const weight = clamp(0.1 - falling * 0.22 * unit);
      ears.hear("fall", mid, weight, THUD / (THUD + unit - 1));
    }
    falling = 0;
  };

  const land = (foot: Foot) => {
    if (foot.lifted) {
      ground.step(foot.at.x, foot.at.z, Math.max(0.07, unit * 0.136), Math.min(1, unit * 0.6));
      ears.hear(footfall, foot.at, tread * (0.7 + 0.8 * running), 1);
    }
    foot.lifted = false;
  };

  const advance = (dt: number) => {
    let wanted = 0;
    let turn = 0;
    let swing = agility * Math.max(1, hurry);
    let gain = 2.4 * swing;
    let most = Infinity;
    if (goal && sit < 0.12) {
      while (route[0] && Math.hypot(route[0].x - root.x, route[0].z - root.z) < CORNER * unit)
        route.shift();
      const next = route[0] ?? goal;
      const dx = next.x - root.x;
      const dz = next.z - root.z;
      const left = Math.hypot(dx, dz) + (route[0] ? unit : 0);
      most = (0.12 * pace + left * 4) * Math.sqrt(agility);
      arrived = !route[0] && left < (arrived ? ASTRAY : 0.05);
      if (!arrived) {
        turn = turnBetween(heading, Math.atan2(-dz * gear, dx * gear));
        const facing = clamp(1.25 - Math.abs(turn) * 1.1, 0.12, 1);
        wanted =
          (gear > 0 ? 1 : -BACKING) *
          pace *
          hurry *
          facing *
          clamp(left / (0.7 * unit * Math.max(hurry, agility)), 0.12, 1);
      } else {
        turn = turnBetween(heading, goal.heading ?? heading);
        gain = 2.4 * agility;
        wanted = 0.0001;
        const settle = 1 - Math.exp(-dt * 3);
        root.x += dx * settle;
        root.z += dz * settle;
        if (Math.abs(turn) < 0.03 && Math.abs(turning) < 0.12) {
          goal = null;
          rested = 0;
        }
      }
    }
    if (!goal) swing = 0;
    speed = clamp(speed + (wanted - speed) * (1 - Math.exp(-dt * 3.2 * agility)), -most, most);
    const swift = Math.abs(speed);
    if (!goal && swift < 0.02) speed = 0;
    const limit = clamp(turn * gain, -swing, swing);
    turning += (limit - turning) * (1 - Math.exp(-dt * 5 * agility));
    heading += turning * dt;
    root.x += Math.cos(heading) * speed * dt;
    root.z -= Math.sin(heading) * speed * dt;
    const busy = goal !== null || swift > 0.02;
    moving += ((busy ? 1 : 0) - moving) * (1 - Math.exp(-dt * 5));
    const least = goal && sit < 0.12 ? pace * hurry * 0.8 : 0;
    const cadence = Math.max(swift, Math.abs(turning) * 0.336 * unit, least);
    const walking = busy && cadence >= 0.02;
    if (walking && !walked) {
      cycle = wrap(lead + gait.stance);
      lead = 0.5 - lead;
    }
    walked = walking;
    const wantsRun = between(1.5, 2.6, speed / pace);
    running += (wantsRun - running) * (1 - Math.exp(-dt * 4 * agility));
    const wantsSprint = gait.sprint ? between(3.4, 5, speed / pace) : 0;
    sprinting += (wantsSprint - sprinting) * (1 - Math.exp(-dt * 5));
    const long = lerp(stride, blend((run) => run.stride) * unit, running);
    if (walking) cycle = wrap(cycle + (cadence * dt) / long);
    return { walking, cadence, long };
  };

  const blend = (of: (run: Run) => number) =>
    gait.sprint ? lerp(of(gait.run), of(gait.sprint), sprinting) : of(gait.run);

  const lift = (foot: Foot) => {
    foot.lifted = true;
    foot.from.copy(foot.at);
    foot.fromHeading = foot.heading;
  };

  const rest = (foot: Foot, dt: number) => {
    foot.lift *= Math.exp(-dt * 14);
    foot.free *= Math.exp(-dt * 14);
    if (driven) foot.planted.y = ground.heightAt(foot.planted.x, foot.planted.z) + act.perch;
    foot.at.y += (foot.planted.y - foot.at.y) * (1 - Math.exp(-dt * 20));
  };

  const nextHome = (foot: Foot) =>
    homeOf(foot, root.x + drift.x * LEAD, root.z + drift.z * LEAD, heading, ease(poise));

  const grasped = (foot: Foot) => {
    const { at, weight } = act.paws[foot.name];
    if (weight > HELD) {
      foot.held = foot.lifted = true;
      foot.shuffle = -1;
      foot.lift = 0;
      foot.free = 0;
      foot.at.copy(at);
      foot.heading = heading;
      foot.planted.copy(homeOf(foot, root.x, root.z, heading, ease(poise)));
      return true;
    }
    if (foot.held) {
      foot.held = false;
      lift(foot);
      foot.shuffle = 0;
    }
    return false;
  };

  const letGo = () => {
    for (const foot of feet) {
      if (act.paws[foot.name].weight === 0) continue;
      foot.at.copy(pawAt(foot));
      foot.held = true;
    }
  };

  const shift = (foot: Foot, dt: number) => {
    foot.shuffle = Math.min(1, foot.shuffle + (dt * Math.sqrt(agility)) / SHUFFLE);
    foot.planted.copy(nextHome(foot));
    const k = ease(foot.shuffle);
    const rise = Math.sin(Math.PI * foot.shuffle);
    foot.at.lerpVectors(foot.from, foot.planted, k);
    foot.at.y += rise * 0.05 * unit;
    foot.free *= Math.exp(-dt * 14);
    foot.lift = Math.max(foot.lift * Math.exp(-dt * 14), rise * 0.4);
    foot.heading = foot.fromHeading + turnBetween(foot.fromHeading, heading) * k;
    if (foot.shuffle >= 1) {
      land(foot);
      foot.shuffle = -1;
    }
  };

  const galloping = () => running * blend((run) => run.free);

  const carry = (dt: number, cadence: number, long: number) => {
    const free = galloping();
    const stance = lerp(
      gait.stance,
      blend((run) => run.stance),
      running,
    );
    for (const foot of feet) {
      if (grasped(foot)) continue;
      const share = wrap(
        cycle +
          lerp(
            gait.phase[foot.name],
            blend((run) => run.phase[foot.name]),
            running,
          ),
      );
      const fresh = !foot.lifted || foot.shuffle >= 0;
      const late = fresh && 1 - share < (1 - stance) * LATE;
      if (late && foot.shuffle < 0) {
        foot.shuffle = 0;
        lift(foot);
      }
      if (share < stance || late) {
        if (foot.shuffle >= 0) {
          shift(foot, dt);
          continue;
        }
        land(foot);
        rest(foot, dt);
        continue;
      }
      if (fresh) {
        foot.shuffle = -1;
        foot.began = share;
        lift(foot);
      }
      const t = clamp((share - foot.began) / (1 - foot.began));
      const left = Math.min(1.1, (1 - share + stance * 0.5) * (long / cadence));
      const later = heading + clamp(turning * left, -0.7, 0.7);
      const mid = (heading + later) / 2;
      const ahead = speed * left;
      foot.planted.lerp(
        homeOf(foot, root.x + Math.cos(mid) * ahead, root.z - Math.sin(mid) * ahead, later, 0),
        fresh ? 1 : 1 - Math.exp(-dt * AIMING),
      );
      const flight = foot.hind ? HIND : FORE;
      const k = ease(t ** lerp(1, flight.late, free));
      const rise = Math.sin(Math.PI * t ** swung);
      const step = rise * gait.lift[foot.hind ? 1 : 0] * (1 + 0.7 * running * supple) * unit;
      foot.at.lerpVectors(foot.from, foot.planted, k);
      foot.at.y += lerp(step, flight.rise(t) * legs[foot.hind ? 1 : 0] * scale, free);
      foot.free = free;
      foot.fold = flight.fold(t);
      foot.reach = flight.reach(t);
      foot.lift = Math.max(foot.lift * Math.exp(-dt * 14), rise);
      foot.heading = foot.fromHeading + turnBetween(foot.fromHeading, later) * k;
    }
  };

  const shuffle = (dt: number) => {
    const slack = driven ? STAGGER : SLACK;
    for (const foot of feet) {
      if (grasped(foot)) continue;
      nextHome(foot);
      const off =
        Math.hypot(foot.at.x - spot.x, foot.at.z - spot.z) +
        Math.abs(turnBetween(foot.heading, heading)) * 0.3;
      const others = feet.some((other) => other.hind === foot.hind && other.shuffle >= 0);
      const free = act.air <= 0 && foot.shuffle < 0;
      if (free && (foot.lifted || (off > slack * unit && !others))) {
        foot.shuffle = 0;
        lift(foot);
      }
      if (foot.shuffle >= 0) shift(foot, driven ? dt * SCRAMBLE : dt);
      else rest(foot, dt);
    }
  };

  const [seatX, seatY] = resting?.hips ?? [0, 0];
  const trunk = resting?.trunk ?? [0, 0, 0, 0];
  const neck = resting?.neck ?? [0, 0, 0];
  const curl = resting?.curl ?? 0;
  const hips = new THREE.Vector3();
  const wheelbase = Math.abs(rig.rest("humerus_L").x - rig.rest("femur_L").x);
  const local = new THREE.Vector3();
  const vector = new THREE.Vector3();
  const other = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const face = new THREE.Quaternion();
  const paw = new THREE.Vector3();
  const socket = new THREE.Vector3();
  const bent = new THREE.Vector3();
  const across = new THREE.Vector3(0, 0, 1);
  const upward = new THREE.Vector3(0, 1, 0);
  const ahead = new THREE.Vector3(1, 0, 0);

  const intoBody = (world: THREE.Vector3, out = local) => {
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    const x = world.x - root.x;
    const z = world.z - root.z;
    return out.set((x * c - z * s) / scale, (world.y - root.y) / scale, (x * s + z * c) / scale);
  };
  const toWorld = (at: THREE.Vector3, out: THREE.Vector3) => {
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    const { x, y, z } = at;
    return out.set(
      root.x + (x * c + z * s) * scale,
      root.y + y * scale,
      root.z + (z * c - x * s) * scale,
    );
  };
  const limp = (unit > HEAVY ? createHeavy : createLimp)(rig, species, {
    heightAt: ground.heightAt,
    toWorld,
    toLocal: (world, out) => intoBody(world, out),
  });

  const stepped = new THREE.Vector3();
  const pawAt = (foot: Foot) => {
    const held = act.paws[foot.name];
    return stepped.lerpVectors(foot.at, held.at, held.weight);
  };
  const liftOf = (foot: Foot) => {
    const held = act.paws[foot.name];
    return foot.lift * (1 - held.weight) + held.curl * held.weight;
  };

  const facing = new THREE.Vector3();
  const tipped = new THREE.Quaternion();
  const soleOf = (foot: Foot) => {
    const { normal, weight } = act.paws[foot.name];
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    facing.set(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
    facing.lerpVectors(upward, facing, weight).normalize();
    tipped.setFromUnitVectors(upward, facing);
    return facing;
  };

  const along = new THREE.Vector3();
  const above = new THREE.Vector3();
  const beside = new THREE.Vector3();
  const touch = (part: Part, share: number, around: number, hold: Touch) => {
    const [from, to, turned] = PARTS[part];
    const [top, low, wide] = species.bulk[part];
    const start = local.copy(rig.at(from));
    along.copy(rig.at(to)).sub(start);
    start.addScaledVector(along, share);
    along.normalize();
    const turn = rig.turnOf(turned);
    above.copy(upward).applyQuaternion(turn);
    above.addScaledVector(along, -above.dot(along)).normalize();
    beside.crossVectors(along, above);
    const tall = (top - low) / 2;
    const [c, s] = [Math.cos(around), Math.sin(around)];
    start.addScaledVector(above, (top + low) / 2 + c * tall).addScaledVector(beside, s * wide);
    toWorld(start, hold.at);
    above.multiplyScalar(c / tall).addScaledVector(beside, s / wide);
    const [hc, hs] = [Math.cos(heading), Math.sin(heading)];
    hold.normal.set(above.x * hc + above.z * hs, above.y, above.z * hc - above.x * hs).normalize();
  };

  const supple = 1 - gait.stiff;
  const swung = lerp(0.72, 0.62, gait.stiff);
  const missing = (socket: THREE.Vector3, ankle: THREE.Vector3, longest: number) => {
    if (socket.distanceTo(ankle) <= longest) return 0;
    const flat = Math.hypot(socket.x - ankle.x, socket.z - ankle.z);
    const tall = Math.sqrt(Math.max(0, longest * longest - flat * flat));
    return Math.max(0, socket.y - ankle.y - tall);
  };
  const folded = (foot: Foot, target: THREE.Vector3) => {
    const { weight } = act.paws[foot.name];
    return lerp(clamp(1.1 - (target.x - foot.home.x) / (0.42 * size), 0.1, 1.5), 1, weight);
  };

  const freedom = (foot: Foot) => foot.free * (1 - act.paws[foot.name].weight);

  const rolled = (span: THREE.Vector3, target: THREE.Vector3, angle: number) => {
    quat.setFromAxisAngle(across, angle).premultiply(face);
    return vector.copy(span).applyQuaternion(quat).add(target);
  };
  const rollOff = (
    span: THREE.Vector3,
    target: THREE.Vector3,
    socket: THREE.Vector3,
    longest: number,
    angle: number,
    most: number,
  ): THREE.Vector3 => {
    if (most === 0 || rolled(span, target, angle).distanceTo(socket) <= longest)
      return rolled(span, target, angle);
    vector.subVectors(socket, target).applyQuaternion(quat.copy(face).invert());
    const [from, to] = [Math.atan2(span.y, span.x), Math.atan2(vector.y, vector.x)];
    const toSocket = turnBetween(from + angle, to);
    let [low, high] = [0, clamp(toSocket, Math.min(most, 0), Math.max(most, 0))];
    for (let i = 0; i < 10; i++) {
      const mid = (low + high) / 2;
      if (rolled(span, target, angle + mid).distanceTo(socket) > longest) low = mid;
      else high = mid;
    }
    return rolled(span, target, angle + high);
  };
  const limb = {
    splay: species.splay,
    hoofed: species.style === "hoof" || species.style === "tusker",
  };
  const strikes = {
    L: createStrike(rig, "L", limb),
    R: createStrike(rig, "R", limb),
  };
  const dorsal = new THREE.Vector3();
  const foreleg = (foot: Foot, seated: number, bob: number, dt: number): number => {
    const { side } = foot;
    const sign = side === "L" ? -1 : 1;
    const lift = liftOf(foot);
    const { weight, lined, across: over, curl } = act.paws[foot.name];
    const strike = strikes[side];
    strike.ease(weight * lined, dt);
    const target = paw.copy(intoBody(pawAt(foot))).addScaledVector(soleOf(foot), foot.home.y);
    dorsal.copy(facing);
    const raised = resting?.hands ? between(0.25, 0.8, seated) : 0;
    if (resting?.hands && raised > 0) {
      const [x, y, z] = resting.hands;
      const jitter = Math.sin(clock * 1.7 + sign) * 0.004;
      other.set(x + jitter, y + jitter, sign * z).add(rig.at(`humerus_${side}`));
      target.lerp(other, raised);
    }
    const swing = clamp(((target.x - foot.home.x) * gait.blade) / size, -0.4, 0.45) * (1 - seated);
    const chestPitch = rig.turnOf("chest");
    const pitch = 2 * Math.atan2(chestPitch.z, chestPitch.w);
    rig.bend(`scapula_${side}`, swing - pitch * 0.72 + bob * 0.02, 0, 0);
    const behind = Math.max(0, foot.home.x - target.x) / size;
    const drag = clamp(behind * 0.9, 0, 0.55) * (1 - seated) * supple;
    const heel = behind * (0.9 + PUSH_OFF * behind) * galloping() * (1 - weight);
    const free = freedom(foot);
    const curled = lerp(lift * 1.05 * folded(foot, target), foot.fold, free);
    const flex = Math.max(curled + drag, heel, raised * 1.25);
    face.setFromAxisAngle(upward, turnBetween(heading, foot.heading)).premultiply(tipped);
    const shoulder = socket.copy(rig.at(`humerus_${side}`));
    const palm = toward(`fingers_${side}`, `hand_${side}`);
    const longest = (bones.humerus + bones.forearm) * 0.985;
    const reaching = foot.reach * free;
    const along = target.x - shoulder.x;
    const below = shoulder.y - target.y;
    if (reaching > 0 && along > 0) {
      const far = Math.sqrt(Math.max(0, (longest + palm.length()) ** 2 - below * below));
      target.x += clamp(far - along, 0, FARTHER * size) * reaching;
    }
    const inLine = Math.atan2(palm.x, palm.y) + Math.atan2(target.x - shoulder.x, below) + COCKED;
    const wrist = rollOff(
      palm,
      target,
      shoulder,
      longest,
      lerp(-flex, inLine, reaching),
      -0.9 * (1 - weight) * (1 - seated) * (1 - reaching),
    );
    const elbow = strike.elbow(
      other.set(-1 + 0.3 * weight, -0.1 - 0.5 * weight, sign * (0.12 + 0.4 * weight)),
      over * weight,
    );
    if (strike.line > 0) wrist.lerp(strike.wrist(shoulder, target, elbow), strike.line);
    const short = missing(shoulder, wrist, (bones.humerus + bones.forearm) * 0.998);
    const joint = bendLimb(shoulder, wrist, bones.humerus, bones.forearm, elbow);
    rig.aim(
      `humerus_${side}`,
      toward(`humerus_${side}`, `forearm_${side}`),
      bent.subVectors(joint, shoulder),
    );
    rig.aim(
      `forearm_${side}`,
      toward(`forearm_${side}`, `hand_${side}`),
      bent.subVectors(wrist, rig.at(`forearm_${side}`)),
    );
    rig.hold(`hand_${side}`, quat);
    quat
      .setFromAxisAngle(across, lerp(lift, foot.fold * 1.6, free) * -0.35 - raised * 1.5)
      .premultiply(face);
    rig.hold(`fingers_${side}`, quat);
    strike.pose(dorsal, curl * over, dt);
    return short;
  };

  const hindleg = (foot: Foot, seated: number): number => {
    const { side } = foot;
    const { weight } = act.paws[foot.name];
    const sign = side === "L" ? -1 : 1;
    const lift = liftOf(foot);
    const target = paw.copy(intoBody(pawAt(foot))).addScaledVector(soleOf(foot), foot.home.y);
    const roll = clamp(((foot.home.x - target.x) * 1.1) / size, 0, 0.6) * (1 - seated) * supple;
    const early = clamp(((target.x - foot.home.x) * gait.heel) / size, 0, 0.6) * (1 - weight);
    const flat = lerp(early * supple, resting?.sole ?? 0, seated);
    const [high, wide] = resting?.knees ?? [0, 0];
    face
      .setFromAxisAngle(upward, turnBetween(heading, foot.heading) + sign * seated * -0.16)
      .premultiply(tipped);
    const hip = socket.copy(rig.at(`femur_${side}`));
    const instep = toward(`toes_${side}`, `foot_${side}`);
    const longest = (bones.femur + bones.tibia) * 0.985;
    const hock = rollOff(
      instep,
      target,
      hip,
      longest,
      -lerp(lift * 0.75 * folded(foot, target), foot.fold, freedom(foot)) - roll + flat,
      -1,
    );
    const short = missing(hip, hock, (bones.femur + bones.tibia) * 0.998);
    const joint = bendLimb(
      hip,
      hock,
      bones.femur,
      bones.tibia,
      other.set(
        1,
        0.15 - 0.55 * running * (1 - weight) + seated * high,
        sign * (0.1 + seated * wide),
      ),
    );
    rig.aim(`femur_${side}`, toward(`femur_${side}`, `tibia_${side}`), bent.subVectors(joint, hip));
    rig.aim(
      `tibia_${side}`,
      toward(`tibia_${side}`, `foot_${side}`),
      bent.subVectors(hock, rig.at(`tibia_${side}`)),
    );
    rig.hold(`foot_${side}`, quat);
    quat.setFromAxisAngle(across, lift * -0.3).premultiply(face);
    rig.hold(`toes_${side}`, quat);
    return short;
  };

  const trail = (name: string, rest: THREE.Vector3 | undefined, curl: number, seated: number) => {
    if (!rest) return;
    const reach = rest.length();
    vector.copy(rest).applyQuaternion(rig.turnOf(name));
    const floor = species.tail.thick - rig.at(name).y;
    const sink = clamp(floor, -reach * 0.94, reach * 0.5);
    const flat = Math.sqrt(reach * reach - sink * sink);
    other.set(-Math.cos(curl) * flat, sink, Math.sin(curl) * flat);
    vector.lerp(other, seated);
    vector.y = Math.max(vector.y, floor);
    rig.aim(name, rest, vector);
  };

  const trunkbones: string[] = [];
  while (rig.has(`trunk${String(trunkbones.length + 1)}`))
    trunkbones.push(`trunk${String(trunkbones.length + 1)}`);
  const dangle = (dt: number, beat: number, walk: number, angry: number) => {
    const headTurned = rig.turnOf("head");
    const upright = 2 * Math.atan2(headTurned.z, headTurned.w);
    const lifted = Math.max(0, shown.trunk, angry * 0.2);
    const coiled = Math.max(0, -shown.trunk);
    trunkbones.forEach((name, i) => {
      const lag = i * 0.42;
      const loose = 0.3 + i * 0.1;
      const swing =
        Math.sin(clock * 0.62 - lag) * 0.05 +
        Math.sin(clock * 0.27 - lag * 0.7) * 0.05 +
        Math.sin(beat - lag) * 0.06 * walk -
        sway * 0.1;
      const curl =
        Math.sin(clock * 0.41 - lag) * 0.045 + (i > 4 ? Math.sin(clock * 0.9) * 0.05 : 0);
      rig.bend(
        name,
        (i < 3 ? -upright / 3 : 0) +
          curl * loose -
          speed * 0.03 +
          lifted * (TRUMPET[i] ?? 0) +
          coiled * (COIL[i] ?? 0) +
          tuck * (i > 1 ? 0.5 : 0),
        0,
        swing * loose,
      );
    });
    const tip = rig.at(trunkbones.at(-1) ?? "head").y / size;
    tuck = clamp(tuck + (CLEARANCE - tip) * dt * 22, 0, 1);
  };

  const aimed = new THREE.Vector3();
  const headTurn = new THREE.Quaternion();
  const partial = new THREE.Quaternion();
  const still = new THREE.Quaternion();
  const muzzle = new THREE.Vector3(...species.mouth);
  const bite = () => {
    intoBody(act.aim, aimed);
    const from = rig.at("neck1");
    const yaw = Math.atan2(-(aimed.z - from.z), Math.max(0.2 * size, aimed.x - from.x));
    headTurn.setFromAxisAngle(upward, clamp(yaw, -1.2, 1.2) + act.whip);
    headTurn.multiply(partial.setFromAxisAngle(across, act.dive));
    headTurn.multiply(partial.setFromAxisAngle(ahead, act.roll));
    headTurn.slerp(rig.turnOf("head"), 1 - act.reach);
    aimed.sub(vector.copy(muzzle).applyQuaternion(headTurn));
    for (let pass = 0; pass < 4; pass++) {
      for (const [name, share] of STRETCH) {
        const pivot = rig.at(name);
        vector.subVectors(rig.at("head"), pivot).normalize();
        other.subVectors(aimed, pivot).normalize();
        partial.setFromUnitVectors(vector, other);
        still.identity().slerp(partial, act.reach * share);
        rig.hold(name, still.multiply(rig.turnOf(name)));
      }
    }
    rig.hold("head", headTurn);
  };

  const pose = (dt: number) => {
    for (const name of FEELINGS) shown[name] = act[name] + mood[name];
    const s = ease(sit);
    const stand = 1 - s;
    const beat = cycle * Math.PI * 2;
    const walk = moving * stand;
    const breath = Math.sin(clock * (1.5 + walk * 1.4));
    const r = roaring;
    const breathed = between(0, 0.7, r) * (1 - between(0.75, 1.1, r));
    const bellowed = between(0.7, 1.05, r) * (1 - between(ROAR - 1.3, ROAR - 0.25, r));
    const throat = r < 0 ? 0 : 1 - ease(hushing / QUIETING);
    const inhale = breathed * throat;
    const bellow = bellowed * throat;
    const shake = bellow * Math.sin(clock * 47) * 0.006;

    const sloping = slope * walk * (1 - 0.65 * running);
    const crouch = temper.crouch * stand;
    const dip = Math.cos(beat * 2 + 0.6) * 0.012 * walk;
    const free = galloping() * walk;
    const bounding = blend((run) => run.bound);
    const gallop =
      lerp(Math.sin(beat * 2) * gait.bound, Math.sin(beat + 1.6) * bounding, running) *
      walk *
      (1 - free);
    const gather = gathering(cycle) * bounding * free;
    const dive = diving(cycle) * free;
    const hop =
      lerp(Math.cos(beat), diving(cycle), free) * blend((run) => run.hop) * running * walk;
    hips.set(
      lerp(rig.rest("hips").x, seatX, s) + gather * GATHER * size,
      lerp(
        rig.rest("hips").y -
          (species.hip +
            (walk * (gait.drop + running * 0.03) +
              crouch * 0.07 * supple +
              shown.low * 0.2 -
              dip * supple -
              hop) *
              size),
        seatY,
        s,
      ) +
        breath * 0.002 * size -
        Math.sin(sloping) * wheelbase * 0.5,
      Math.sin(beat) * 0.016 * gait.sway * walk * (1 - running) * size,
    );
    rig.place("hips", hips);
    const chestDrop = crouch * 0.1 + shown.low * 0.3;
    const wag = shown.wiggle * Math.sin(clock * 15) * 0.09;
    const shed = (lag: number, wide: number) =>
      shown.shiver * wide * Math.sin(clock * shivering - lag);
    rig.bend(
      "hips",
      s * trunk[0] -
        chestDrop * 0.3 +
        gallop * 0.5 +
        gather * 0.8 -
        dive * DIVE +
        sloping +
        shown.pitch +
        shown.arch * 0.5,
      Math.sin(beat) * 0.07 * walk + wag,
      Math.sin(beat) * 0.04 * gait.sway * walk * (1 - running) + shown.lean + shed(2.6, 0.12),
    );
    rig.bend(
      "spine1",
      s * trunk[1] - chestDrop * 0.2 + dip * 0.6 - gallop - gather * 0.8,
      -Math.sin(beat) * 0.05 * walk + sway * 0.12 - wag,
      shed(2, 0.1),
    );
    rig.bend(
      "spine2",
      s * trunk[2] + inhale * 0.05 - gallop - gather * 0.6 - shown.arch * 0.75,
      -Math.sin(beat) * 0.05 * walk + sway * 0.12,
      shed(1.5, 0.1),
    );
    rig.bend(
      "chest",
      s * trunk[3] +
        inhale * 0.08 -
        bellow * 0.06 +
        gallop * 0.5 +
        gather * 0.3 -
        shown.arch * 0.45,
      -Math.sin(beat - 0.4) * 0.04 * walk,
      -Math.sin(beat) * 0.04 * walk + shed(1, 0.14),
    );
    const swell = 1 + breath * 0.014 + inhale * 0.06 - bellow * 0.03;
    rig.stretch("ribs", 1, 1 + (swell - 1) * 0.6, swell);

    let yaw = 0;
    let tilt = 0;
    if (gaze) {
      const eye = rig.at("head");
      const target = intoBody(gaze);
      yaw = clamp(
        Math.atan2(-(target.z - eye.z), Math.max(0.15 * size, target.x - eye.x)),
        -1.05,
        1.05,
      );
      const flat = Math.hypot(target.x - eye.x, target.z - eye.z);
      tilt = clamp(Math.atan2(target.y - eye.y, Math.max(0.3 * size, flat)), -0.5, 0.45);
    }
    const bound = goal && gear > 0 ? moving : 0;
    yaw = lerp(yaw, clamp(turning * INTO_TURN, -0.5, 0.5), bound);
    tilt *= 1 - bound;
    yaw += (Math.sin(clock * 0.31) * 0.05 + Math.sin(clock * 0.83 + 2) * 0.025) * (1 - bound);
    const follow = 1 - Math.exp(-dt * 3.4);
    lookYaw += (yaw * (1 - bellow * 0.7) - lookYaw) * follow;
    lookPitch += (tilt - lookPitch) * follow;
    const nod =
      (Math.sin(beat * 2 + 0.2) * 0.02 * gait.sway * (1 - running) + gallop * 0.5) * walk +
      gather * 0.15 +
      dive * DIVE * 0.5;
    const drop = temper.headDrop * (0.55 + walk * 0.45) + walk * 0.12 + free * STRETCHED;
    const lift =
      s * 0.02 -
      drop +
      inhale * 0.34 -
      bellow * 0.2 -
      shown.pitch * 0.8 +
      shown.arch * 0.6 +
      ease(alert * 2) * 0.16;
    rig.bend(
      "neck1",
      s * neck[0] + lift * 0.55 + nod + shown.nod * 0.3 - (sloping + dipped) * 0.5,
      lookYaw * 0.3 + shown.turn * 0.35,
    );
    rig.bend(
      "neck2",
      s * neck[1] + lift * 0.45 + nod + shown.nod * 0.3 - (sloping + dipped) * 0.5,
      lookYaw * 0.32 + shown.turn * 0.35,
      shed(0.5, 0.2),
    );
    const level = 0.2;
    rig.bend(
      "head",
      level * 0.35 +
        s * neck[2] +
        lookPitch * 0.8 -
        lift * 0.8 -
        nod * 1.6 +
        inhale * 0.16 +
        bellow * 0.36 +
        shown.nod * 0.4 +
        shake,
      lookYaw * 0.38 + shown.turn * 0.3,
      shake * 2 + lookYaw * 0.08 + shed(0, 0.42),
    );

    if (act.reach > 0) bite();

    const open = Math.max(shown.gape, bellow * (0.86 + Math.sin(clock * 9) * 0.035), inhale * 0.28);
    rig.bend("jaw", species.gape - open * 0.78 - Math.max(0, breath) * 0.006);
    const angry = Math.max(bellow, shown.snarl);
    for (const side of ["L", "R"] as const) {
      const sign = side === "L" ? -1 : 1;
      rig.bend(`lip_${side}`, angry * 0.3, 0, 0);
      const fan =
        species.ear.flap * (0.35 + Math.max(0, Math.sin(clock * 0.9)) * Math.sin(clock * 2.3));
      const flick = twitchSide === sign ? earTwitch : 0;
      rig.bend(
        `ear_${side}`,
        angry * 0.55 * Math.sign(species.ear.fold) +
          Math.sin(clock * 0.57 + sign) * 0.05 -
          ease(alert * 2) * 0.2,
        sign *
          (-0.06 - angry * species.ear.fold - flick * (species.ear.flap > 0 ? 0.25 : 0.7) + fan) +
          shown.ears * SWIVEL,
        sign * angry * -0.3,
      );
      const shut = Math.max(blink, bellow * 0.62, 0.3);
      rig.bend(`lid_up_${side}`, -shut * 0.62);
      rig.bend(`lid_low_${side}`, shut * 0.26);
      rig.bend(`eye_${side}`, lookPitch * 0.15, lookYaw * 0.1);
    }

    for (let i = 1; i <= TAIL; i++) {
      const lag = i * 0.55;
      const idle = Math.sin(clock * 0.9 - lag) * 0.09 + Math.sin(clock * 0.37 - lag * 0.6) * 0.09;
      const swing = (idle + Math.sin(beat - lag) * 0.09 * walk - sway * 0.18) * (0.4 + i * 0.14);
      const name = `tail${String(i)}`;
      const flown = shown.tail + free * STREAMING;
      const rise = (i > 4 ? 0.12 : 0) - species.tail.lift - flown * (i < 3 ? 0.45 : 0.12);
      const wave = Math.sin(beat - lag) * 0.07 * free;
      rig.bend(name, Math.sin(clock * 0.7 - lag) * 0.03 + rise + wave, swing * stand);
      trail(name, tailbones[i - 1] ?? tailbones[TAIL - 2], i * curl + idle * 1.6, s);
    }

    if (trunkbones.length > 0) dangle(dt, beat, walk, Math.max(bellow * 5, shown.snarl));

    const stretch = (past: number) => {
      let [fore, hind] = [0, 0];
      for (const foot of feet) {
        const short = foot.hind ? hindleg(foot, s) : foreleg(foot, s, Math.sin(beat), past);
        if (foot.lifted) continue;
        if (foot.hind) hind = Math.max(hind, short);
        else fore = Math.max(fore, short);
      }
      return { fore, hind };
    };
    const sinking = (end: keyof typeof sinks, short: number) => {
      const sink = sinks[end];
      const most = Math.min(short, SINK * (1 - 0.65 * running) * size) * walk;
      sink.needed = Math.max(most, sink.needed * Math.exp(-dt * (walk > 0.5 ? RISING : SINKING)));
      sink.depth += (sink.needed - sink.depth) * (1 - Math.exp(-dt * SINKING));
      return sink.depth;
    };
    const short = stretch(dt);
    const [fore, hind] = [sinking("fore", short.fore), sinking("hind", short.hind)];
    dipped = Math.atan2(hind - fore, wheelbase);
    if (Math.max(fore, hind) > 1e-4) {
      hips.y -= hind;
      rig.place("hips", hips);
      rig.hold("hips", quat.setFromAxisAngle(across, dipped).multiply(rig.turnOf("hips")));
      stretch(0);
    }
    rig.settle();
  };

  const express = (dt: number) => {
    clock += dt;
    nextBlink -= dt;
    if (nextBlink < 0) nextBlink = 2.2 + 3.5 * Math.abs(Math.sin(clock * 12.9898));
    blink = nextBlink < 0.2 ? Math.sin((nextBlink / 0.2) * Math.PI) : 0;
    nextTwitch -= dt;
    if (nextTwitch < 0) {
      nextTwitch = 1.8 + 4 * Math.abs(Math.sin(clock * 7.13));
      twitchSide = -twitchSide;
    }
    earTwitch = nextTwitch < 0.28 ? Math.sin((nextTwitch / 0.28) * Math.PI * 2) * 0.7 : 0;
    if (roaring >= 0) {
      const quiet = roaring < BELLOW;
      roaring += dt;
      if (hushing >= 0) hushing += dt;
      else if (quiet && roaring >= BELLOW) silence = say("boast");
      if (roaring > ROAR || hushing > QUIETING) roaring = -1;
    }
    const spin = turnBetween(lastHeading, heading) / Math.max(dt, 1e-4);
    lastHeading = heading;
    swaySpeed += (-sway * 60 - swaySpeed * 9 + spin * 26) * dt;
    sway = clamp(sway + swaySpeed * dt, -1, 1);
  };

  const { group } = animal;
  group.scale.setScalar(scale);
  const stance = () => {
    for (const foot of feet) {
      foot.at.copy(homeOf(foot, root.x, root.z, heading, ease(poise)));
      foot.planted.copy(foot.at);
      foot.heading = heading;
      foot.lifted = false;
      foot.lift = 0;
      foot.free = 0;
      foot.shuffle = -1;
      foot.held = false;
    }
  };
  const under = (hind: boolean) => {
    let sum = 0;
    for (const foot of feet)
      if (foot.hind === hind) sum += foot.lifted ? foot.planted.y : foot.at.y;
    return sum / 2;
  };
  const level = () => (under(true) + under(false)) / 2;

  return {
    animal,
    species,
    act,
    mood,
    limp,
    feet,
    put: (x, z, angle, sitting) => {
      heading = lastHeading = angle;
      root.set(x, 0, z);
      goal = null;
      speed = turning = running = sprinting = sway = swaySpeed = 0;
      for (const sink of [sinks.fore, sinks.hind]) sink.depth = sink.needed = 0;
      slope = dipped = tuck = 0;
      moving = 0;
      wantsSit = sitting && resting !== null;
      sit = poise = wantsSit ? 1 : 0;
      driven = limping = steadfast = false;
      roaring = -1;
      calm(act);
      strikes.L.rest();
      strikes.R.rest();
      stance();
      trod.copy(root);
      drift.set(0, 0, 0);
      root.y = floor = level();
    },
    walkTo: (x, z, angle, haste = 1, way = []) => {
      driven = arrived = false;
      goal = { x, z, heading: angle ?? null };
      hurry = haste;
      wantsSit = false;
      route = way.map((stop) => ({ ...stop }));
      const far = Math.hypot(x - root.x, z - root.z);
      const behind = Math.abs(turnBetween(heading, Math.atan2(root.z - z, x - root.x))) > 2;
      const facing = Math.abs(turnBetween(heading, angle ?? heading)) < 1;
      gear = far < BACK_UP && behind && facing && route.length === 0 ? -1 : 1;
    },
    hasten: (haste) => {
      hurry = haste;
    },
    drive: (x, z, angle) => {
      driven = true;
      goal = null;
      speed = turning = 0;
      root.set(x, root.y, z);
      heading = angle;
    },
    release: () => {
      letGo();
      driven = steadfast = false;
      if (roaring < BELLOW) roaring = -1;
      rested = 0;
      calm(act);
    },
    rise: () => {
      steadfast = true;
      wantsSit = false;
      roaring = -1;
    },
    stand: (upright) => {
      steadfast = upright;
      if (upright) wantsSit = false;
    },
    sit: () => {
      wantsSit = resting !== null;
    },
    drop: () => {
      limp.begin();
      limping = true;
      height = limp.point("mid").y;
      falling = waited = 0;
      goal = null;
    },
    spot: (out) => out.copy(root),
    mouth: (out) => {
      vector.copy(muzzle).applyQuaternion(rig.turnOf("head")).add(rig.at("head"));
      return toWorld(vector, out);
    },
    at: (bone, out) => toWorld(vector.copy(rig.at(bone)), out),
    touch,
    toWorld: (x, y, z, out) => toWorld(vector.set(x, y, z), out),
    say,
    sound: (noise, loud, at = root) => {
      ears.hear(noise, at, loud, 1);
    },
    roar: () => {
      if (roaring >= 0) return;
      roaring = 0;
      hushing = -1;
      silence = undefined;
    },
    quieten: () => {
      if (roaring < 0 || hushing >= 0) return;
      hushing = 0;
      silence?.();
    },
    perk: () => {
      alert = 1;
    },
    watch: (target) => {
      gaze = target;
    },
    isBusy: () => goal !== null || roaring >= 0 || driven || limping,
    isWalking: () => goal !== null,
    isDown: () => limping,
    goalOr: (out) => (goal ? out.set(goal.x, 0, goal.z) : out.copy(root)),
    bearing: () => goal?.heading ?? heading,
    update: (dt) => {
      express(dt);
      alert = Math.max(0, alert - dt * 0.8);
      if (limping) {
        limp.pose();
        thump(dt);
        group.position.y = root.y - act.sink;
        return;
      }
      rested += dt;
      const settles = resting && !goal && !driven && !steadfast && roaring < 0;
      if (settles && rested > resting.after) wantsSit = true;
      sit = clamp(sit + (wantsSit ? dt / (resting?.down ?? 1) : -dt / (resting?.up ?? 1)));
      const settled = clamp(sit + (wantsSit ? 0.45 : -0.45));
      poise += clamp(settled - poise, -dt * 2.2 * agility, dt * 2.2 * agility);
      if (driven) {
        const left = Math.exp(-dt * 5);
        moving *= left;
        running *= left;
        sprinting *= left;
        const pushed = local.subVectors(root, trod).divideScalar(Math.max(dt, 1e-4));
        drift.lerp(pushed.setY(0), 1 - Math.exp(-dt * AIMING));
        shuffle(dt);
      } else {
        drift.multiplyScalar(Math.exp(-dt * AIMING));
        const { walking, cadence, long } = advance(dt);
        if (walking) carry(dt, cadence, long);
        else shuffle(dt);
      }
      trod.copy(root);
      floor += (level() - floor) * (1 - Math.exp(-dt * (driven ? 18 : 8)));
      slope +=
        (Math.atan2(under(false) - under(true), wheelbase * scale) - slope) *
        (1 - Math.exp(-dt * 8));
      root.y = floor + act.air;
      group.position.copy(root);
      group.position.y -= act.sink;
      group.rotation.y = heading;
      pose(dt);
      const { wind } = animal.wear;
      const lag = 1 - Math.exp(-dt * 5);
      wind.x += (-speed * 0.03 * size - wind.x) * lag;
      wind.y += (speed * 0.006 * size - wind.y) * lag;
      wind.z += (sway * 0.09 * size - wind.z) * lag;
    },
  };
}
