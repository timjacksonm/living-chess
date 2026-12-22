import type * as THREE from "three/webgpu";
import type { Sunlight } from "./shafts.ts";

export interface BoardView {
  root: THREE.Object3D;
  toSun: THREE.Vector3;
  sunlight: Sunlight;
  heightAt: (x: number, z: number) => number;
  setControl: (control: ArrayLike<number>) => void;
  setGlow: (squares: Iterable<number>, prey?: Iterable<number>) => void;
  step: (x: number, z: number, radius: number, weight: number) => void;
  bleed: (x: number, z: number, radius: number, depth: number) => void;
  leaves: THREE.Texture;
  hull: readonly THREE.BufferGeometry[];
  update: (dt: number) => void;
}
