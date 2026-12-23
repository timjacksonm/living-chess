import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import { squareCenter } from "../../board/squares.ts";
import type { Thicket } from "../../render/contracts.ts";
import { type JungleAssets, type Placement, shapeOf } from "./assets.ts";
import { type Look, plant } from "./foliage.ts";
import type { Influence } from "./influence.ts";

interface Stand {
  shapes: readonly string[];
  count: number;
  ring: readonly [number, number];
  scale: number;
  look: Look;
}

const GOLDEN = 2.39996;
const RISING = 1.5;
const PARTING = 2;
const LUSH: readonly Stand[] = [
  {
    shapes: ["taro_0", "taro_1"],
    count: 7,
    ring: [0.1, 0.66],
    scale: 0.85,
    look: { tint: [1, 1, 0.95], shine: 0.05, through: 1.1, tall: 2.9 },
  },
  {
    shapes: ["fern_0", "fern_1"],
    count: 9,
    ring: [0.35, 0.85],
    scale: 0.85,
    look: { tint: [0.95, 0.95, 0.85], through: 1.1, tall: 3.6 },
  },
  {
    shapes: ["broad_0", "broad_1", "calathea_0"],
    count: 9,
    ring: [0.6, 0.98],
    scale: 0.75,
    look: { tint: [1, 1, 0.95], shine: 0.12, tall: 2.6 },
  },
  {
    shapes: ["orchid_0", "marigold_1"],
    count: 8,
    ring: [0.7, 1],
    scale: 1.1,
    look: { tint: [1, 1, 1], through: 0.7, sway: 0.6, tall: 1.5 },
  },
];
const WITHERED: readonly Stand[] = [
  {
    shapes: ["bramble_0", "bramble_1"],
    count: 6,
    ring: [0.1, 0.5],
    scale: 0.8,
    look: { tint: [0.75, 0.68, 0.7], through: 0, tall: 2.6 },
  },
  {
    shapes: ["shrub_0", "shrub_1", "shrub_3"],
    count: 12,
    ring: [0.3, 0.92],
    scale: 1.5,
    look: { tint: [0.62, 0.56, 0.55], through: 0, tall: 1.9 },
  },
  {
    shapes: ["deadfern_0", "deadfern_1", "deadfern_3"],
    count: 15,
    ring: [0.25, 0.98],
    scale: 0.95,
    look: { tint: [0.75, 0.62, 0.52], through: 0.7, tall: 4 },
  },
];

const chance = (seed: number) => {
  const value = Math.sin(seed * 91.17) * 43758.5453;
  return value - Math.floor(value);
};

export function createThicket(
  assets: JungleAssets,
  influence: Influence,
): { group: THREE.Group; thicket: Thicket; update: (dt: number) => void } {
  const spot = uniform(new THREE.Vector3());
  const risen = uniform(0);
  const stand = (stands: readonly Stand[]) => {
    const group = new THREE.Group();
    stands.forEach(({ shapes, count, ring: [near, far], scale, look }, layer) => {
      shapes.forEach((shape, which) => {
        const spots: Placement[] = [];
        for (let i = which; i < count; i += shapes.length) {
          const seed = layer * 100 + i;
          const turn = i * GOLDEN + layer;
          const out = near + (far - near) * Math.sqrt((i + 0.5) / count);
          spots.push([
            Math.cos(turn) * out,
            -0.05,
            Math.sin(turn) * out,
            chance(seed) * 6.28,
            scale * (0.85 + 0.3 * chance(seed + 7)),
            0,
            (chance(seed + 13) - 0.5) * 0.3,
            (chance(seed + 29) - 0.5) * 0.3,
          ]);
        }
        const mesh = plant(assets, influence, shapeOf(assets, shape), look, spots, { spot, risen });
        mesh.frustumCulled = false;
        group.add(mesh);
      });
    });
    return group;
  };
  const lush = stand(LUSH);
  const withered = stand(WITHERED);
  const group = new THREE.Group();
  group.add(lush, withered);
  let wanted = 0;
  let share = 0;
  let warm = 0;
  let dry = false;
  return {
    group,
    thicket: {
      raise: (square, isWithered) => {
        const { x, z } = squareCenter(square);
        if (dry !== isWithered || spot.value.x !== x || spot.value.z !== z) share = 0;
        spot.value.set(x, assets.heightAt(x, z), z);
        dry = isWithered;
        wanted = 1;
      },
      risen: () => share,
      part: () => {
        wanted = 0;
      },
    },
    update: (dt) => {
      share =
        wanted > share ? Math.min(1, share + dt / RISING) : Math.max(wanted, share - dt / PARTING);
      risen.value = share;
      warm = Math.min(4, warm + 1);
      lush.visible = warm < 4 || (share > 0 && !dry);
      withered.visible = warm < 4 || (share > 0 && dry);
    },
  };
}
