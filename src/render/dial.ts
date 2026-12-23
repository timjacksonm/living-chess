import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";

export const dial = (value: number) => uniform(value);
export const dye = (color: readonly [number, number, number]) =>
  uniform(new THREE.Vector3(...color));
