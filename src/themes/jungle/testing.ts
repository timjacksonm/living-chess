import { readFileSync } from "node:fs";
import type { BirdFrame, PerchSpot } from "./assets.ts";
import { buildOf, perchesOf } from "./birds.ts";
import type { BirdName, Build } from "./flock.ts";

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../public/assets/jungle/${name}`, import.meta.url), "utf8"),
  ) as unknown;
const { perch_spots: spots } = read("placements.json") as { perch_spots: PerchSpot[] };
const frames = read("birds.json") as Record<BirdName, BirdFrame>;

export const NAMES = ["parrot", "parrot", "turaco", "turaco", "hornbill"] as const;
export const PERCHES = perchesOf(spots);
export const BUILDS = Object.fromEntries(
  Object.entries(frames).map(([name, frame]) => [name, buildOf(frame)]),
) as Record<BirdName, Build>;
