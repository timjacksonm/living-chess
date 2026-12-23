import type * as THREE from "three/webgpu";
import { dFdx, dFdy, float, texture } from "three/tsl";

const BIAS = -0.5;
const STRETCH = 2 ** BIAS;

export const detail = (map: THREE.Texture, at: THREE.Node<"vec2">) =>
  texture(map, at).bias(float(BIAS));

export const sharpened = (change: THREE.Node<"vec2">) => change.mul(STRETCH);

export interface Spread {
  x: THREE.Node<"vec2">;
  y: THREE.Node<"vec2">;
}

export const spreadOf = (at: THREE.Node<"vec2">): Spread => ({
  x: sharpened(dFdx(at)).toVar(),
  y: sharpened(dFdy(at)).toVar(),
});

export const detailWithin = (map: THREE.Texture, at: THREE.Node<"vec2">, spread: Spread) =>
  texture(map, at).grad(spread.x, spread.y);
