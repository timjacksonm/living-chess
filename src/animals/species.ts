export const FEET = ["hindL", "foreL", "hindR", "foreR"] as const;
export type FootName = (typeof FEET)[number];
type Pair = readonly [number, number];
type Girth = readonly [top: number, low: number, wide: number];
type Tint = readonly [number, number, number];

export type Style = "cat" | "ape" | "tusker" | "hoof" | "dart";
export type Fright = Readonly<
  Partial<Record<"low" | "arch" | "pitch" | "nod" | "gape" | "snarl" | "tail", number>>
>;

export interface Run {
  phase: Record<FootName, number>;
  stance: number;
  stride: number;
  bound: number;
  hop: number;
  free: number;
}

export interface Species {
  style: Style;
  voice: number;
  fright: Fright;
  scale: number;
  size: number;
  gape: number;
  fur: { long: number; thick: number; strand: number; ticked: number };
  middle: number;
  agility: number;
  hip: number;
  gait: {
    phase: Record<FootName, number>;
    stance: number;
    stride: number;
    pace: number;
    lift: Pair;
    bound: number;
    stiff: number;
    drop: number;
    heel: number;
    sway: number;
    blade: number;
    dash: number;
    run: Run;
    sprint?: Run;
  };
  bulk: { tall: number; girth: number; trunk: Girth; neck: Girth };
  rest: {
    hips: Pair;
    trunk: readonly [number, number, number, number];
    neck: readonly [number, number, number];
    fore: Pair;
    hind: Pair;
    sole: number;
    knees: Pair;
    hands: readonly [number, number, number] | null;
    curl: number;
    down: number;
    up: number;
    after: number;
  } | null;
  tail: { thick: number; lift: number };
  mouth: readonly [number, number, number];
  iris: readonly [Tint, Tint];
  splay?: number;
  pupil: Pair;
  ear: { fold: number; flap: number };
  hide: number;
}

const WALK = { hindL: 0, foreL: 0.25, hindR: 0.5, foreR: 0.75 };
const TROT = { hindL: 0, foreL: 0.52, hindR: 0.5, foreR: 0.02 };
const STROLL = { hindL: 0, foreL: 0.21, hindR: 0.5, foreR: 0.71 };
const AMBLE = { hindL: 0, foreL: 0.17, hindR: 0.5, foreR: 0.67 };
const GALLOP = { hindL: 0, foreL: 0.65, hindR: 0.14, foreR: 0.5 };

export const lion: Species = {
  style: "cat",
  voice: 1,
  fright: { low: 0.45, gape: 0.7, snarl: 1, tail: 0.3 },
  scale: 1.25,
  size: 1,
  splay: 0.4,
  gape: 0.285,
  fur: { long: 0.02, thick: 0.00124, strand: 0.0052, ticked: 0 },
  middle: 0.7,
  agility: 1,
  hip: 0.03,
  gait: {
    phase: WALK,
    stance: 0.66,
    stride: 1.02,
    pace: 0.95,
    lift: [0.12, 0.09],
    bound: 0,
    stiff: 0,
    drop: 0.035,
    heel: 1.8,
    sway: 1.2,
    blade: 0.7,
    dash: 4,
    run: { phase: GALLOP, stance: 0.36, stride: 2.8, bound: 0.42, hop: 0.04, free: 0.8 },
  },
  bulk: { tall: 1.36, girth: 0.5, trunk: [0.14, -0.41, 0.22], neck: [0.13, -0.22, 0.17] },
  rest: {
    hips: [-0.45, 0.275],
    trunk: [0.98, 0.12, -0.08, -0.26],
    neck: [-0.62, -0.12, -0.22],
    fore: [0.275, 0.78],
    hind: [-0.17, 1.42],
    sole: 1.4,
    knees: [0.5, 0.55],
    hands: null,
    curl: 0.3,
    down: 1.7,
    up: 1.25,
    after: 1.1,
  },
  tail: { thick: 0.035, lift: 0 },
  mouth: [0.255, -0.15, 0],
  ear: { fold: 0.75, flap: 0 },
  hide: 0,
  iris: [
    [0.62, 0.25, 0.032],
    [0.24, 0.085, 0.012],
  ],
  pupil: [0.31, 0.31],
};

export const lioness: Species = {
  ...lion,
  scale: 1.13,
  voice: 1.16,
  gait: {
    ...lion.gait,
    dash: 7.6,
    sprint: { phase: GALLOP, stance: 0.29, stride: 4.2, bound: 0.68, hop: 0.06, free: 1 },
  },
};

export const mongoose: Species = {
  style: "dart",
  voice: 0.95,
  fright: { low: 0.25, arch: 0.75, gape: 0.6, snarl: 1, tail: 1 },
  scale: 0.9,
  size: 0.45,
  gape: 0.29,
  fur: { long: 0.034, thick: 0.00135, strand: 0.0052, ticked: 1 },
  middle: 0.42,
  agility: 2.4,
  hip: 0.02,
  gait: {
    phase: TROT,
    stance: 0.4,
    stride: 1.3,
    pace: 4,
    lift: [0.14, 0.12],
    bound: 0.14,
    stiff: 0,
    drop: 0.03,
    heel: 0,
    sway: 1,
    blade: 0.6,
    dash: 3,
    run: { phase: GALLOP, stance: 0.26, stride: 2.9, bound: 0.5, hop: 0.07, free: 0.9 },
  },
  bulk: { tall: 1.6, girth: 0.42, trunk: [0.07, -0.17, 0.11], neck: [0.06, -0.07, 0.07] },
  rest: {
    hips: [-0.075, 0.345],
    trunk: [1.3, 0.1, 0.02, -0.12],
    neck: [-0.3, -0.35, -0.6],
    fore: [0.14, 0.8],
    hind: [0.0, 1.05],
    sole: 1.12,
    knees: [0.1, 0.25],
    hands: [0.1, -0.125, -0.012],
    curl: 0.12,
    down: 0.75,
    up: 0.4,
    after: 0.5,
  },
  tail: { thick: 0.03, lift: 0.05 },
  mouth: [0.165, -0.045, 0],
  ear: { fold: 0.75, flap: 0 },
  hide: 0,
  iris: [
    [0.52, 0.2, 0.03],
    [0.2, 0.06, 0.01],
  ],
  pupil: [0.46, 0.31],
};

export const meerkat: Species = {
  ...mongoose,
  voice: 1.1,
  scale: 0.82,
  fur: { long: 0.026, thick: 0.00125, strand: 0.0048, ticked: 1 },
  tail: { thick: 0.024, lift: 0.05 },
  mouth: [0.13, -0.047, 0],
  iris: [
    [0.07, 0.03, 0.012],
    [0.026, 0.011, 0.005],
  ],
  pupil: [0.54, 0.4],
};

export const okapi: Species = {
  style: "hoof",
  voice: 1,
  fright: { low: 0.2, pitch: 0.08, nod: 0.25, gape: 0.35, tail: 0.6 },
  scale: 0.98,
  size: 1,
  gape: 0.137,
  fur: { long: 0.013, thick: 0.00118, strand: 0.0046, ticked: 0 },
  middle: 0.95,
  agility: 1.1,
  hip: 0.02,
  gait: {
    phase: AMBLE,
    stance: 0.64,
    stride: 1.05,
    pace: 1.05,
    lift: [0.1, 0.09],
    bound: 0,
    stiff: 0,
    drop: 0.035,
    heel: 0.9,
    sway: 0.8,
    blade: 0.7,
    dash: 4.4,
    run: { phase: GALLOP, stance: 0.32, stride: 2.9, bound: 0.12, hop: 0.05, free: 0.5 },
  },
  bulk: { tall: 1.72, girth: 0.42, trunk: [0.09, -0.36, 0.19], neck: [0.08, -0.2, 0.1] },
  rest: null,
  tail: { thick: 0.03, lift: 0 },
  mouth: [0.36, -0.06, 0],
  ear: { fold: 0.6, flap: 0 },
  hide: 0,
  iris: [
    [0.075, 0.036, 0.018],
    [0.03, 0.015, 0.008],
  ],
  pupil: [0.66, 0.42],
};

export const elephant: Species = {
  style: "tusker",
  voice: 1,
  fright: { low: 0.1, pitch: 0.05, nod: 0.3, gape: 0.4, snarl: 1 },
  scale: 1.02,
  size: 1.5,
  gape: 0.16,
  fur: { long: 0, thick: 0.002, strand: 0.0046, ticked: 0 },
  middle: 0.95,
  agility: 1.15,
  hip: 0.004,
  gait: {
    phase: STROLL,
    stance: 0.7,
    stride: 0.8,
    pace: 0.62,
    lift: [0.042, 0.04],
    bound: 0,
    stiff: 0.5,
    drop: 0.05,
    heel: 0,
    sway: 2,
    blade: 1.3,
    dash: 2.7,
    run: { phase: STROLL, stance: 0.54, stride: 1.05, bound: 0, hop: 0, free: 0 },
  },
  bulk: { tall: 1.2, girth: 0.5, trunk: [0.38, -0.46, 0.4], neck: [0.39, -0.34, 0.3] },
  rest: null,
  tail: { thick: 0.04, lift: 0 },
  mouth: [0.53, -1.16, 0],
  iris: [
    [0.26, 0.12, 0.035],
    [0.09, 0.04, 0.014],
  ],
  pupil: [0.33, 0.33],
  ear: { fold: -0.85, flap: 0.16 },
  hide: 1,
};

export const mandrill: Species = {
  style: "ape",
  voice: 1,
  fright: { low: 0.35, arch: 0.25, gape: 0.95, snarl: 1 },
  scale: 1.18,
  size: 0.75,
  splay: 0.1,
  gape: 0.22,
  fur: { long: 0.034, thick: 0.00138, strand: 0.0052, ticked: 0.7 },
  middle: 0.55,
  agility: 1.5,
  hip: 0.02,
  gait: {
    phase: WALK,
    stance: 0.62,
    stride: 0.98,
    pace: 1.2,
    lift: [0.11, 0.09],
    bound: 0.01,
    stiff: 0,
    drop: 0.035,
    heel: 0,
    sway: 1,
    blade: 0.6,
    dash: 4,
    run: { phase: GALLOP, stance: 0.34, stride: 2.6, bound: 0.3, hop: 0.04, free: 0.7 },
  },
  bulk: { tall: 1.3, girth: 0.46, trunk: [0.1, -0.3, 0.18], neck: [0.11, -0.2, 0.13] },
  rest: {
    hips: [-0.2, 0.17],
    trunk: [1.12, 0.12, 0.04, -0.12],
    neck: [-0.5, -0.3, -0.36],
    fore: [0.2, 0.72],
    hind: [0.2, 1.35],
    sole: 0,
    knees: [1.1, 0.5],
    hands: null,
    curl: 0,
    down: 1.2,
    up: 0.8,
    after: 0.9,
  },
  tail: { thick: 0.03, lift: 0 },
  mouth: [0.24, -0.07, 0],
  iris: [
    [0.42, 0.2, 0.04],
    [0.18, 0.07, 0.015],
  ],
  pupil: [0.31, 0.31],
  ear: { fold: 0.35, flap: 0 },
  hide: 0.35,
};
