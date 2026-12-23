import type { Spot } from "../../board/paths.ts";
import type { Course } from "./course.ts";

export const MOST = 900;
export const BEAT = 1 / 12;
export const LEDGER = 192;
export const DRYING = 0.014;
const SPLIT = 2;
const THIN = 0.045;
const WIDE = 0.15;
const GROWTH = 0.011;
const LASTS = 20;
const FAINT = 0.012;
const STAINS = 90;
const DRY = 0.05;
const BANK = 0.3;
const SEEPING = 7;
const LAG = 0.35;

export interface Parcel extends Spot {
  age: number;
  strength: number;
  tempo: number;
  drift: number;
}

interface Stain extends Spot {
  beside: boolean;
  left: number;
  depth: number;
}

export interface Runoff {
  parcels: readonly Parcel[];
  ledger: Float32Array;
  pour: (x: number, z: number, depth: number) => void;
  stain: (x: number, z: number, depth: number) => void;
  update: (dt: number, now: number, rain: number) => void;
}

export const widthOf = ({ age }: Parcel) => Math.min(WIDE, THIN + GROWTH * age);
export const densityOf = (parcel: Parcel) =>
  parcel.strength * Math.exp(-parcel.age / LASTS) * (THIN / widthOf(parcel)) ** 0.8;

export function createRunoff(course: Course, random: () => number = Math.random): Runoff {
  const parcels: Parcel[] = [];
  const stains: Stain[] = [];
  const ledger = new Float32Array(LEDGER);
  let head = 0;

  const pour = (x: number, z: number, depth: number) => {
    for (let i = 0; i < SPLIT; i++) {
      if (parcels.length >= MOST) parcels.shift();
      const [nearX, nearZ] = [x + (random() - 0.5) * 0.08, z + (random() - 0.5) * 0.08];
      parcels.push({
        ...(course.isWet(nearX, nearZ) ? { x: nearX, z: nearZ } : { x, z }),
        age: -LAG * random(),
        strength: depth * (0.25 + 0.6 * random()),
        tempo: 0.7 + 0.6 * random(),
        drift: (random() - 0.5) * 0.7,
      });
    }
  };

  const move = (parcel: Parcel, dt: number) => {
    const [fx, fz] = course.flowAt(parcel.x, parcel.z);
    const speed = parcel.tempo * Math.min(1, Math.max(0, parcel.age));
    const sway = Math.sin(parcel.age * 1.7 + parcel.drift * 20) * parcel.drift;
    const [dx, dz] = [(fx - fz * sway) * speed * dt, (fz + fx * sway) * speed * dt];
    const ways = [
      [dx, dz],
      [fx * speed * dt, fz * speed * dt],
    ] as const;
    const way = ways.find(([ax, az]) => course.isWet(parcel.x + ax, parcel.z + az));
    const { x, z } = way
      ? { x: parcel.x + way[0], z: parcel.z + way[1] }
      : course.onward(parcel.x, parcel.z);
    parcel.x = x;
    parcel.z = z;
  };

  return {
    parcels,
    ledger,
    pour,
    stain: (x, z, depth) => {
      const water = course.waterNear(x, z);
      if (!water) return;
      if (stains.length >= STAINS) stains.shift();
      const beside = Math.hypot(water.x - x, water.z - z) < BANK;
      stains.push({ ...water, beside, left: SEEPING, depth });
    },
    update: (dt, now, rain) => {
      for (; head < now / BEAT + 1; head++) ledger[(head + 2) % LEDGER] = 0;
      for (const stain of stains) {
        stain.depth *= Math.exp(-dt * DRYING);
        const flow = (stain.beside ? 1 : 0) + 2 * rain;
        if (flow === 0) continue;
        stain.left -= dt * flow;
        if (random() < dt * flow * 0.35) pour(stain.x, stain.z, stain.depth * 0.5);
      }
      for (let i = stains.length - 1; i >= 0; i--)
        if (stains[i]!.left <= 0 || stains[i]!.depth < DRY) stains.splice(i, 1);
      for (let i = parcels.length - 1; i >= 0; i--) {
        const parcel = parcels[i]!;
        parcel.age += dt;
        move(parcel, dt);
        const over = course.isMouth(parcel.x, parcel.z);
        if (over) {
          const at = now / BEAT;
          const share = at % 1;
          const slot = Math.floor(at) % LEDGER;
          ledger[slot]! += densityOf(parcel) * (1 - share);
          ledger[(slot + 1) % LEDGER]! += densityOf(parcel) * share;
        }
        if (!over && densityOf(parcel) > FAINT) continue;
        parcels.splice(i, 1);
      }
    },
  };
}
