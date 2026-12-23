import * as THREE from "three/webgpu";
import { between, clamp, ease } from "../../animals/blend.ts";
import type { BirdName } from "./flock.ts";

export interface Pose {
  visible: boolean;
  at: THREE.Vector3;
  heading: number;
  pitch: number;
  roll: number;
  yaw: number;
  dip: number;
  tilt: number;
  neck: number;
  open: [right: number, left: number];
  lift: number;
  bend: number;
  twist: number;
  vigour: number;
  fan: number;
  cock: number;
  legs: number;
  grip: number;
  foothold: THREE.Vector3;
  gape: number;
  crest: number;
  fluff: number;
  nod: number;
  sway: number;
  bob: number;
  flick: number;
  reach: [right: number, left: number];
}

export const rest = (): Pose => ({
  visible: false,
  at: new THREE.Vector3(0, -40, 0),
  heading: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
  dip: 0,
  tilt: 0,
  neck: 0,
  open: [0, 0],
  lift: 0,
  bend: 0,
  twist: 0,
  vigour: 0,
  fan: 0,
  cock: 0,
  legs: 0,
  grip: 0,
  foothold: new THREE.Vector3(),
  gape: 0,
  crest: 0,
  fluff: 0,
  nod: 0,
  sway: 0,
  bob: 0,
  flick: 0,
  reach: [0, 0],
});

export interface Habit {
  call: (lasts: number) => void;
  update: (bird: Pose, dt: number, settled: boolean) => void;
}

type Whim = "preen" | "rouse" | "stretch" | "flirt" | "turn" | "wipe" | "doze";
type Act = Whim | "call";

const LASTS: Record<Whim, readonly [number, number]> = {
  preen: [3.2, 6],
  rouse: [1.3, 1.6],
  stretch: [2.4, 3.2],
  flirt: [0.7, 1.1],
  turn: [0.34, 0.42],
  wipe: [1.5, 2.1],
  doze: [4, 8],
};

const LIKES: Record<BirdName, Partial<Record<Whim, number>>> = {
  parrot: { preen: 3, rouse: 2, stretch: 1.5, turn: 1.5, doze: 1 },
  turaco: { preen: 1.5, rouse: 1, stretch: 1, flirt: 3, turn: 2.5 },
  hornbill: { preen: 2, rouse: 1.5, stretch: 1, wipe: 3, turn: 1 },
};

const ALERT: Record<BirdName, { every: readonly [number, number]; far: number; tilt: number }> = {
  parrot: { every: [0.8, 3.2], far: 1.1, tilt: 0.45 },
  turaco: { every: [0.35, 1.6], far: 1.35, tilt: 0.15 },
  hornbill: { every: [0.9, 2.8], far: 1.2, tilt: 0.35 },
};

const SNAP = 20;
const BREATHS = 2.6;
const NOTES = 15;

export function habitOf(name: BirdName, random: () => number = Math.random): Habit {
  const range = ([least, most]: readonly [number, number]) => least + (most - least) * random();
  const alert = ALERT[name];
  const likes = Object.entries(LIKES[name]) as [Whim, number][];
  const choose = () => {
    let left = random() * likes.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [act, weight] of likes) {
      left -= weight;
      if (left <= 0) return act;
    }
    return "preen";
  };
  const gaze = { yaw: 0, dip: 0, tilt: 0, left: 0 };
  let wait = range([1.5, 5]);
  let doing: {
    act: Act;
    past: number;
    lasts: number;
    side: 1 | -1;
    from: number;
    by: number;
  } | null = null;
  let breath = random() * 6;

  return {
    call: (lasts) => {
      doing = { act: "call", past: 0, lasts, side: 1, from: 0, by: 0 };
    },
    update: (bird, dt, settled) => {
      breath += dt * BREATHS;
      gaze.left -= dt;
      if (gaze.left <= 0) {
        gaze.left = range(alert.every);
        gaze.yaw = (random() * 2 - 1) * alert.far;
        gaze.dip = random() * 0.55 - 0.35;
        gaze.tilt = random() < 0.35 ? (random() * 2 - 1) * alert.tilt : 0;
      }
      let { yaw, dip, tilt } = gaze;
      let snap = SNAP;
      let [gape, crest, fluff, nod, sway, bob, flick] = [0, 0.15, 0.12, 0, 0, 0, 0];
      const reach: [number, number] = [0, 0];
      if (settled && !doing) {
        wait -= dt;
        if (wait <= 0) {
          const act = choose();
          const side = random() < 0.5 ? 1 : -1;
          doing = {
            act,
            past: 0,
            lasts: range(LASTS[act]),
            side,
            from: bird.heading,
            by: side * range([0.5, 1.5]),
          };
        }
      }
      if (doing) {
        doing.past += dt;
        const { act, past, lasts, side } = doing;
        const share = clamp(past / lasts);
        const held = between(0, 0.16, share) * (1 - between(0.86, 1, share));
        switch (act) {
          case "preen":
            yaw = side * 2.15 * held;
            dip =
              -0.75 * held + 0.09 * Math.sin(past * 21) * held * Math.max(0, Math.sin(past * 2.3));
            tilt = -side * 0.4 * held;
            gape = 0.35 * held * Math.max(0, Math.sin(past * 21));
            fluff += 0.55 * held;
            reach[side > 0 ? 1 : 0] = 0.1 * held;
            snap = 9;
            break;
          case "rouse": {
            const shake = ease(Math.sin(Math.PI * share));
            fluff += 1.1 * between(0, 0.35, share) * (1 - between(0.7, 1, share));
            sway = 0.16 * Math.sin(past * 52) * shake;
            tilt = 0.5 * Math.sin(past * 52 + 0.9) * shake;
            yaw = 0;
            dip = 0.1;
            reach[0] = reach[1] = 0.09 * shake;
            flick = 0.4 * shake;
            snap = 60;
            break;
          }
          case "stretch":
            reach[side > 0 ? 1 : 0] = 0.86 * held;
            sway = side * 0.13 * held;
            flick = 0.8 * held;
            nod = -0.16 * held;
            yaw = -side * 0.4;
            dip = 0.1;
            break;
          case "call":
            gape = held * (name === "turaco" ? 0.5 + 0.5 * Math.sin(past * NOTES) : 1);
            crest = held;
            nod = (name === "hornbill" ? 0.22 : 0.1) * held + 0.05 * gape;
            dip = 0.28 * held;
            yaw *= 0.3;
            fluff += 0.3 * gape;
            break;
          case "flirt":
            crest = held;
            flick = held * Math.max(0, Math.sin(past * 15));
            nod = -0.1 * held * Math.sin(past * 15);
            bob = 0.012 * held * Math.sin(past * 15);
            break;
          case "turn": {
            const part = ease(share);
            bird.heading = doing.from + doing.by * part;
            bob = 0.05 * Math.sin(Math.PI * share);
            reach[0] = reach[1] = 0.16 * Math.sin(Math.PI * share);
            yaw = doing.by * (1 - part);
            break;
          }
          case "wipe":
            nod = -0.42 * held;
            dip = -0.85 * held;
            yaw = 0.5 * held * Math.sin(past * 9);
            tilt = 0.7 * held * Math.sin(past * 9);
            snap = 34;
            break;
          case "doze":
            yaw = side * 0.25;
            dip = -0.25 * held;
            fluff += 0.75 * held;
            nod = -0.05 * held;
            snap = 3;
            break;
        }
        if (share >= 1) {
          doing = null;
          wait = range([1.2, 6]);
        }
      }
      const near = 1 - Math.exp(-dt * snap);
      const soft = 1 - Math.exp(-dt * 11);
      bird.yaw += (yaw - bird.yaw) * near;
      bird.dip += (dip - bird.dip) * near;
      bird.tilt += (tilt - bird.tilt) * near;
      bird.sway += (sway - bird.sway) * near;
      bird.gape += (gape - bird.gape) * (1 - Math.exp(-dt * 30));
      bird.crest += (crest - bird.crest) * soft;
      bird.fluff += (fluff + 0.05 * Math.sin(breath) - bird.fluff) * soft;
      bird.nod += (nod - bird.nod) * soft;
      bird.bob += (bob - bird.bob) * (1 - Math.exp(-dt * 40));
      bird.flick += (flick - bird.flick) * soft;
      bird.reach[0] += (reach[0] - bird.reach[0]) * soft;
      bird.reach[1] += (reach[1] - bird.reach[1]) * soft;
    },
  };
}
