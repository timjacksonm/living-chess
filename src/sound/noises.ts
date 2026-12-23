import type { Style } from "../animals/species.ts";

export const CALLS = ["boast", "threat", "alarm", "scream", "mutter", "grip"] as const;
export type Call = (typeof CALLS)[number];

export const NOISES = [
  "lion_roar",
  "lion_growl",
  "lion_snarl",
  "lion_hold",
  "elephant_trumpet",
  "elephant_roar",
  "elephant_snort",
  "mandrill_bark",
  "mandrill_grunt",
  "mandrill_scream",
  "okapi_snort",
  "okapi_scream",
  "okapi_chuff",
  "pawn_chitter",
  "pawn_bark",
  "pawn_snarl",
  "pawn_shriek",
  "step_heavy",
  "step_hoof",
  "step_soft",
  "fall",
  "bite",
  "crack",
  "rustle",
  "thunder",
  "parrot_whistle",
  "turaco_call",
  "hornbill_call",
  "hornbill_wings",
  "wings_flutter",
] as const;
export type Noise = (typeof NOISES)[number];

export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Ears {
  hear: (noise: Noise, at: Spot, loud: number, pitch: number) => (() => void) | undefined;
}

export const DEAF: Ears = { hear: () => undefined };

export const VOICES: Record<Style, Record<Call, Noise>> = {
  cat: {
    boast: "lion_roar",
    threat: "lion_snarl",
    alarm: "lion_growl",
    scream: "lion_snarl",
    mutter: "lion_growl",
    grip: "lion_hold",
  },
  ape: {
    boast: "mandrill_bark",
    threat: "mandrill_bark",
    alarm: "mandrill_bark",
    scream: "mandrill_scream",
    mutter: "mandrill_grunt",
    grip: "mandrill_grunt",
  },
  tusker: {
    boast: "elephant_trumpet",
    threat: "elephant_trumpet",
    alarm: "elephant_snort",
    scream: "elephant_roar",
    mutter: "elephant_snort",
    grip: "elephant_roar",
  },
  hoof: {
    boast: "okapi_scream",
    threat: "okapi_snort",
    alarm: "okapi_snort",
    scream: "okapi_scream",
    mutter: "okapi_chuff",
    grip: "okapi_snort",
  },
  dart: {
    boast: "pawn_bark",
    threat: "pawn_snarl",
    alarm: "pawn_bark",
    scream: "pawn_shriek",
    mutter: "pawn_chitter",
    grip: "pawn_snarl",
  },
};

export const FOOTFALLS: Record<Style, readonly [noise: Noise, loud: number]> = {
  cat: ["step_soft", 0.16],
  ape: ["step_soft", 0.14],
  tusker: ["step_heavy", 0.3],
  hoof: ["step_hoof", 0.3],
  dart: ["step_soft", 0.06],
};
