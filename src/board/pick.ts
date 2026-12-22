import * as THREE from "three/webgpu";

export interface Limb {
  from: THREE.Vector3;
  to: THREE.Vector3;
  thick: number;
}
export type Body = readonly Limb[];

const SNUG = 0.35;
const met = new THREE.Vector3();
const sight = new THREE.Ray();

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

export function isHidden(from: THREE.Vector3, to: THREE.Vector3, bodies: readonly Body[]): boolean {
  sight.origin.copy(from);
  sight.direction.copy(to).sub(from).normalize();
  const long = from.distanceTo(to);
  return bodies.some((body) =>
    body.some(
      (limb) =>
        sight.distanceSqToSegment(limb.from, limb.to, met) < limb.thick ** 2 &&
        met.distanceTo(from) < long,
    ),
  );
}
