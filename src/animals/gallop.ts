type Knot = readonly [share: number, value: number];

export function curve(...knots: Knot[]): (share: number) => number {
  const slopes = knots.map((_, i) => {
    const [before, after] = [knots[i - 1], knots[i + 1]];
    return before && after ? (after[1] - before[1]) / (after[0] - before[0]) : 0;
  });
  const spans = knots.slice(1).map((to, i) => {
    const from = knots[i] ?? to;
    const wide = to[0] - from[0];
    const [leaving, arriving] = [(slopes[i] ?? 0) * wide, (slopes[i + 1] ?? 0) * wide];
    return { start: from[0], end: to[0], wide, from: from[1], to: to[1], leaving, arriving };
  });
  return (share) => {
    let value = 0;
    for (const { start, end, wide, from, to, leaving, arriving } of spans) {
      const t = Math.min(1, Math.max(0, (share - start) / wide));
      value =
        from * (1 + 2 * t) * (1 - t) ** 2 +
        leaving * t * (1 - t) ** 2 +
        to * t * t * (3 - 2 * t) +
        arriving * t * t * (t - 1);
      if (share <= end) break;
    }
    return value;
  };
}

export interface Swing {
  late: number;
  rise: (share: number) => number;
  fold: (share: number) => number;
  reach: (share: number) => number;
}

export const HIND: Swing = {
  late: 1.18,
  rise: curve([0, 0], [0.12, 0.31], [0.26, 0.42], [0.42, 0.38], [0.65, 0.26], [0.84, 0.2], [1, 0]),
  fold: curve([0, 0], [0.14, 0.95], [0.3, 1.35], [0.5, 1.15], [0.68, 0.5], [0.82, -0.1], [1, 0]),
  reach: () => 0,
};
export const FORE: Swing = {
  late: 0.87,
  rise: curve([0, 0], [0.12, 0.24], [0.3, 0.35], [0.45, 0.32], [0.7, 0.24], [0.88, 0.17], [1, 0]),
  fold: curve([0, 0], [0.14, 0.75], [0.33, 1.5], [0.48, 1.4], [0.64, 0.6], [0.78, 0], [1, 0]),
  reach: curve([0, 0], [0.36, 0], [0.7, 1], [0.86, 1], [1, 0]),
};

const GATHERED = 0.8;
const DIVING = 0.53;
const HOLLOW = 0.6;
const swell = (cycle: number, peak: number) => Math.cos((cycle - peak) * Math.PI * 2);
export const gathering = (cycle: number) => {
  const arch = swell(cycle, GATHERED);
  return arch > 0 ? arch : arch * HOLLOW;
};
export const diving = (cycle: number) => swell(cycle, DIVING);
