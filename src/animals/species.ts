export const FEET = ["hindL", "foreL", "hindR", "foreR"] as const;
export type FootName = (typeof FEET)[number];
type Pair = readonly [number, number];

export interface Species {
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
    run: { phase: Record<FootName, number>; stance: number; stride: number; bound: number };
  };
  bulk: { tall: number; reach: number; girth: number };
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
}

const WALK = { hindL: 0, foreL: 0.25, hindR: 0.5, foreR: 0.75 };
const TROT = { hindL: 0, foreL: 0.52, hindR: 0.5, foreR: 0.02 };
const LOPE = { hindL: 0, foreL: 0.42, hindR: 0.18, foreR: 0.6 };

export const lion: Species = {
  scale: 1.25,
  size: 1,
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
    run: { phase: LOPE, stance: 0.36, stride: 2.1, bound: 0.1 },
  },
  bulk: { tall: 1.36, reach: 0.72, girth: 0.5 },
  rest: {
    hips: [-0.25, 0.275],
    trunk: [0.98, 0.12, -0.08, -0.26],
    neck: [-0.62, -0.12, -0.22],
    fore: [0.475, 0.78],
    hind: [0.03, 1.42],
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
};

export const mongoose: Species = {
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
    run: { phase: LOPE, stance: 0.3, stride: 2, bound: 0.26 },
  },
  bulk: { tall: 1.6, reach: 0.5, girth: 0.42 },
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
};
