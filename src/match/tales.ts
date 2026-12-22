import type { Style } from "../animals/species.ts";
import type { Spot } from "../board/paths.ts";
import { lengthOf } from "../board/routes.ts";
import { squareCenter } from "../board/squares.ts";
import type { Beast } from "../animals/beast.ts";
import { hasRoom } from "../fights/defy.ts";
import { unitOf } from "../fights/duel.ts";
import type { Tale } from "../fights/index.ts";
import type { Actor } from "./troupe.ts";

const SHORE = 7;
const WIDEST = 1.3;
const RAYS = 14;
const STEPS = [2, 2.6, 3.2, 3.9, 4.6];
const BESIDE = 0.55;
const BODY = 0.72;
const NERVES: Record<Style, { flees: number; defies: number }> = {
  cat: { flees: 0.2, defies: 0.65 },
  ape: { flees: 0.35, defies: 0.5 },
  tusker: { flees: 0.15, defies: 0.7 },
  hoof: { flees: 0.55, defies: 0.35 },
  dart: { flees: 0.5, defies: 0.3 },
};
const HUGE = 1.6;
const STARTLED = 0.5;

export interface Scene {
  hunter: Beast;
  prey: Beast;
  from: Spot;
  square: Spot;
  home: Spot;
  others: readonly { at: Spot; unit: number }[];
}

export const bystanders = (actors: readonly Actor[], but: readonly Actor[]): Scene["others"] =>
  actors
    .filter((actor) => !but.includes(actor))
    .map(({ square, beast }) => ({ at: squareCenter(square), unit: unitOf(beast) }));

const gapTo = (at: Spot, from: Spot, to: Spot) => {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const along = ((at.x - from.x) * dx + (at.z - from.z) * dz) / (dx * dx + dz * dz);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(at.x - from.x - dx * t, at.z - from.z - dz * t);
};

export function refugesOf({ hunter, prey, from, square, home, others }: Scene): Spot[] {
  const wide = Math.max(unitOf(hunter), unitOf(prey));
  const heading = Math.atan2(square.z - from.z, square.x - from.x);
  const found: Spot[] = [];
  for (let ray = 0; ray < RAYS; ray++) {
    const angle = heading + WIDEST * (((ray + 0.5) / RAYS) * 2 - 1);
    for (const far of STEPS) {
      const spot = { x: square.x + Math.cos(angle) * far, z: square.z + Math.sin(angle) * far };
      const ashore = Math.max(Math.abs(spot.x), Math.abs(spot.z)) < SHORE;
      const clear = others.every(
        ({ at, unit }) =>
          gapTo(at, square, spot) > BESIDE * (unit + wide) &&
          gapTo(at, home, spot) > BESIDE * (unit + wide) &&
          lengthOf(at, [spot]) > BODY * (unit + wide),
      );
      if (!ashore || !clear) break;
      if (far > 1.6 * unitOf(prey)) found.push(spot);
    }
  }
  return found;
}

export function taleOf(scene: Scene): Tale {
  const { hunter, prey } = scene;
  const { flees, defies } = NERVES[prey.species.style];
  const brave = unitOf(prey) > HUGE * unitOf(hunter);
  const strikes = hasRoom(hunter, prey) ? defies : 0;
  const chance = Math.random();
  if (chance < strikes) return { defiant: true };
  if (brave || chance > strikes + flees + (defies - strikes) * STARTLED) return {};
  const refuges = refugesOf(scene);
  return { refuge: refuges[Math.floor(Math.random() * refuges.length)] };
}
