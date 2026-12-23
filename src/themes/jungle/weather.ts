import { ease } from "../../animals/blend.ts";

export interface Sky {
  cloud: number;
  rain: number;
  wet: number;
  mist: number;
  flash: number;
  thunder: number;
}

export const SEASONS = ["fair", "gathering", "shower", "clearing"] as const;
export type Season = (typeof SEASONS)[number];

export const isSeason = (name: string | null): name is Season =>
  SEASONS.some((season) => season === name);

export interface Weather {
  sky: Readonly<Sky>;
  turn: (to: Season) => void;
  update: (dt: number) => void;
}

const LASTS: Record<Season, readonly [least: number, most: number]> = {
  fair: [130, 230],
  gathering: [20, 28],
  shower: [45, 75],
  clearing: [28, 36],
};
const FIRST_FAIR = 75;
const NEXT: Record<Season, Season> = {
  fair: "gathering",
  gathering: "shower",
  shower: "clearing",
  clearing: "fair",
};
const DRIFT = { every: [16, 40], lasts: [8, 17], deep: [0.3, 0.62] } as const;
const THUNDER = { first: [7, 11], every: [11, 24], late: [1.4, 4.2], loud: [0.45, 1] } as const;
const EASES = { cloud: 5, rain: 4.5, soaks: 14, dries: 60, mist: 9 };
const FLASH = 0.42;

export function createWeather(random: () => number = Math.random, glare = 1): Weather {
  const between = ([least, most]: readonly [number, number]) => least + (most - least) * random();
  const sky: Sky = { cloud: 0, rain: 0, wet: 0, mist: 0, flash: 0, thunder: 0 };
  let season: Season = "fair";
  let left = FIRST_FAIR;
  let drift = { until: between(DRIFT.every), deep: 0 };
  let strike = Infinity;
  let gust = 0;
  let rolling: { wait: number; loud: number }[] = [];

  const turn = (to: Season) => {
    season = to;
    left = between(LASTS[to]);
    const stormy = to === "gathering" || to === "shower";
    strike = stormy ? Math.min(strike, between(THUNDER.first)) : Infinity;
  };
  const near = (value: number, goal: number, seconds: number, dt: number) =>
    value + (goal - value) * (1 - Math.exp(-dt / seconds));

  return {
    sky,
    turn,
    update: (dt) => {
      left -= dt;
      if (left <= 0) turn(NEXT[season]);
      drift.until -= dt;
      if (drift.until <= 0)
        drift =
          drift.deep > 0
            ? { until: between(DRIFT.every), deep: 0 }
            : { until: between(DRIFT.lasts), deep: between(DRIFT.deep) };
      strike -= dt;
      if (strike <= 0) {
        const loud = between(THUNDER.loud);
        sky.flash = Math.max(sky.flash, loud * glare);
        rolling.push({ wait: between(THUNDER.late) * (1.6 - loud), loud });
        strike = between(THUNDER.every);
      }
      gust += dt;
      const storming = season === "gathering" || season === "shower";
      const cloudy = storming ? 0.94 : drift.deep;
      const pouring = season === "shower" ? 0.78 + 0.22 * Math.sin(gust * 0.31) : 0;
      sky.cloud = near(sky.cloud, cloudy, EASES.cloud, dt);
      sky.rain = near(sky.rain, pouring, EASES.rain, dt);
      sky.wet = near(
        sky.wet,
        sky.rain > 0.08 ? 1 : 0,
        sky.rain > 0.08 ? EASES.soaks : EASES.dries,
        dt,
      );
      sky.mist = near(sky.mist, sky.wet * (1 - 0.6 * ease(sky.rain)), EASES.mist, dt);
      sky.flash *= Math.exp(-dt / FLASH);
      sky.thunder = 0;
      for (const roll of rolling) {
        roll.wait -= dt;
        if (roll.wait <= 0) sky.thunder = Math.max(sky.thunder, roll.loud);
      }
      rolling = rolling.filter(({ wait }) => wait > 0);
    },
  };
}
