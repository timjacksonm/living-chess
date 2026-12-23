import type * as THREE from "three/webgpu";
import type { Ears } from "../sound/noises.ts";
import type { Sunlight } from "./shafts.ts";

export interface Skies {
  readonly rain: number;
  readonly thunder: number;
}

export interface Thicket {
  raise: (square: number, withered: boolean) => void;
  risen: () => number;
  part: () => void;
}

export interface BoardView {
  root: THREE.Object3D;
  toSun: THREE.Vector3;
  waterfall: THREE.Vector3;
  beams: Sunlight;
  weather: { sky: Skies };
  wet: THREE.Node<"float">;
  heightAt: (x: number, z: number) => number;
  setControl: (control: ArrayLike<number>) => void;
  setGlow: (squares: Iterable<number>, prey?: Iterable<number>) => void;
  setChosen: (squares: Iterable<number>) => void;
  step: (x: number, z: number, radius: number, weight: number) => void;
  bleed: (x: number, z: number, radius: number, depth: number) => void;
  waterNear: (x: number, z: number) => { x: number; z: number } | null;
  thicket: Thicket;
  partCanopy: (over: { x: number; z: number } | null) => void;
  leaves: THREE.Texture;
  hull: readonly THREE.BufferGeometry[];
  face: (camera: THREE.Camera) => void;
  heardBy: (ears: Ears) => void;
  update: (dt: number) => void;
}
