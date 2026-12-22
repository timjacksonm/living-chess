import * as THREE from "three/webgpu";

export interface Limb {
  from: THREE.Vector3;
  to: THREE.Vector3;
  thick: number;
}
export type Body = readonly Limb[];

const SNUG = 0.35;
const met = new THREE.Vector3();

export function pickBody(ray: THREE.Ray, bodies: readonly Body[]): number | null {
  let inside: number | null = null;
  let beside: number | null = null;
  let nearest = Infinity;
  let closest = 1;
  bodies.forEach((body, i) => {
    for (const { from, to, thick } of body) {
      const off = Math.sqrt(Math.max(0, ray.distanceSqToSegment(from, to, met))) / thick;
      if (off < closest) {
        closest = off;
        beside = i;
      }
      const far = met.distanceTo(ray.origin);
      if (off < SNUG && far < nearest) {
        nearest = far;
        inside = i;
      }
    }
  });
  return inside ?? beside;
}
