import * as THREE from "three/webgpu";

export interface Body {
  x: number;
  z: number;
  heading: number;
  tall: number;
  reach: number;
  girth: number;
}

const ball = new THREE.Sphere();
const hit = new THREE.Vector3();
const PARTS = [-0.75, 0, 0.75];

export function pickBody(ray: THREE.Ray, bodies: readonly Body[]): number | null {
  let chosen: number | null = null;
  let nearest = Infinity;
  bodies.forEach((body, i) => {
    for (const part of PARTS) {
      const along = part * body.reach;
      ball.center.set(
        body.x + Math.cos(body.heading) * along,
        body.tall * (0.55 + 0.25 * Math.max(0, part)),
        body.z - Math.sin(body.heading) * along,
      );
      ball.radius = body.girth;
      if (!ray.intersectSphere(ball, hit)) continue;
      const far = hit.distanceTo(ray.origin);
      if (far < nearest) {
        nearest = far;
        chosen = i;
      }
    }
  });
  return chosen;
}
