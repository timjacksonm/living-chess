import * as THREE from "three/webgpu";
import { FEET, type FootName } from "./species.ts";

export interface PawHold {
  at: THREE.Vector3;
  normal: THREE.Vector3;
  weight: number;
  curl: number;
  lined: number;
  across: number;
}

export interface Act {
  low: number;
  pitch: number;
  arch: number;
  wiggle: number;
  gape: number;
  snarl: number;
  tail: number;
  air: number;
  perch: number;
  sink: number;
  aim: THREE.Vector3;
  reach: number;
  dive: number;
  whip: number;
  roll: number;
  nod: number;
  turn: number;
  lean: number;
  trunk: number;
  ears: number;
  shiver: number;
  paws: Record<FootName, PawHold>;
}

const CALM = {
  low: 0,
  pitch: 0,
  arch: 0,
  wiggle: 0,
  gape: 0,
  snarl: 0,
  tail: 0,
  air: 0,
  perch: 0,
  sink: 0,
  reach: 0,
  dive: 0,
  whip: 0,
  roll: 0,
  nod: 0,
  turn: 0,
  lean: 0,
  trunk: 0,
  ears: 0,
  shiver: 0,
};

export const createAct = (): Act => ({
  ...CALM,
  aim: new THREE.Vector3(),
  paws: Object.fromEntries(
    FEET.map((name) => [
      name,
      {
        at: new THREE.Vector3(),
        normal: new THREE.Vector3(0, 1, 0),
        weight: 0,
        curl: 0,
        lined: 0,
        across: 0,
      },
    ]),
  ) as Record<FootName, PawHold>,
});

export function calm(act: Act) {
  Object.assign(act, CALM);
  for (const paw of Object.values(act.paws)) {
    paw.weight = paw.curl = paw.lined = paw.across = 0;
    paw.normal.set(0, 1, 0);
  }
}

export const FEELINGS = [
  "low",
  "pitch",
  "arch",
  "wiggle",
  "gape",
  "snarl",
  "tail",
  "nod",
  "turn",
  "lean",
  "trunk",
  "ears",
  "shiver",
] as const;
export type Mood = Record<(typeof FEELINGS)[number], number>;
export const createMood = (): Mood => Object.fromEntries(FEELINGS.map((name) => [name, 0])) as Mood;
