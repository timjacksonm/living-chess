import * as THREE from "three/webgpu";
import { type Body, isHidden } from "../board/pick.ts";
import { squareCenter } from "../board/squares.ts";
import { outlineOf } from "./outline.ts";
import type { Actor, Troupe } from "./troupe.ts";

export interface Farewell {
  king: { x: number; z: number };
  winner: { x: number; z: number };
  fallen: boolean;
  veiled: (from: THREE.Vector3) => number;
}

const SPREAD = 0.8;
const LYING = 0.3;
const LONG = 0.45;

export function farewellTo(king: Actor, hunter: Actor, vigil: number, troupe: Troupe): Farewell {
  const { beast } = king;
  const fallen = beast.isDown();
  const lies = fallen ? beast.limp.point("mid") : squareCenter(king.square);
  const stands = squareCenter(vigil);
  const { bulk, size, scale } = hunter.beast.species;
  const tall = bulk.tall * size * scale;
  const ahead = new THREE.Vector3(lies.x - stands.x, 0, lies.z - stands.z).setLength(tall * LONG);
  const middle = new THREE.Vector3(stands.x, tall * 0.55, stands.z);
  const guard: Body = [
    {
      from: middle.clone().sub(ahead),
      to: middle.clone().add(ahead),
      thick: bulk.girth * size * scale,
    },
  ];
  const others = troupe
    .actors()
    .filter((actor) => actor !== king && actor !== hunter)
    .map(({ beast }) => outlineOf(beast));
  const body = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].map(([x = 0, z = 0]) => new THREE.Vector3(lies.x + x * SPREAD, LYING, lies.z + z * SPREAD));
  const head = middle
    .clone()
    .add(ahead)
    .setY(tall * 0.9);
  const share = (from: THREE.Vector3, points: THREE.Vector3[], bodies: readonly Body[]) =>
    points.filter((point) => isHidden(from, point, bodies)).length / points.length;
  return {
    king: { x: lies.x, z: lies.z },
    winner: stands,
    fallen,
    veiled: (from) =>
      0.7 * share(from, body, [...others, guard]) + 0.3 * share(from, [middle, head], others),
  };
}
