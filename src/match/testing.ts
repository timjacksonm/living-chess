import * as THREE from "three/webgpu";
import type { Beast } from "../animals/beast.ts";
import type { Cast } from "../animals/cast.ts";
import { type Kind, beastOn, bumpy } from "../animals/testing.ts";
import type { BoardView } from "../render/contracts.ts";

export const thickets: { square: number; withered: boolean; parted: boolean }[] = [];

export const chosen = new Set<number>();

export const glowing = new Set<number>();

export const skies = { rain: 0, thunder: 0 };

export const board = {
  weather: { sky: skies },
  toSun: new THREE.Vector3(-0.52, 0.8, -0.38),
  heightAt: bumpy,
  step: () => undefined,
  bleed: () => undefined,
  waterNear: () => null,
  setGlow: (squares: Iterable<number>) => {
    glowing.clear();
    for (const square of squares) glowing.add(square);
  },
  setChosen: (squares: Iterable<number>) => {
    chosen.clear();
    for (const square of squares) chosen.add(square);
  },
  setControl: () => undefined,
  partCanopy: () => undefined,
  thicket: {
    raise: (square: number, withered: boolean) => {
      thickets.push({ square, withered, parted: false });
    },
    risen: () => 1,
    part: () => {
      const last = thickets.at(-1);
      if (last) last.parted = true;
    },
  },
} as unknown as BoardView;

export function casting(): { cast: Cast; made: Beast[] } {
  const made: Beast[] = [];
  return {
    made,
    cast: {
      make: (name) => {
        const { beast } = beastOn(bumpy, { kind: name.replace(/^\w+?_/, "") as Kind });
        made.push(beast);
        return beast;
      },
    },
  };
}
