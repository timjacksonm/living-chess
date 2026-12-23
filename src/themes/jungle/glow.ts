import * as THREE from "three/webgpu";
import { attribute, float, positionLocal, vec3 } from "three/tsl";
import type { Point } from "./assets.ts";
import type { Influence } from "./influence.ts";

const CEILING = -0.3;

function bake(shape: THREE.BufferGeometry, spots: Point[]) {
  const position = shape.getAttribute("position");
  const normal = shape.getAttribute("normal");
  const glow = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y >= CEILING) continue;
    const x = position.getX(i);
    const z = position.getZ(i);
    for (const [spotX, spotY, spotZ] of spots) {
      const [dx, dy, dz] = [spotX - x, spotY - y, spotZ - z];
      const near = dx * dx + dy * dy + dz * dz;
      const along = dx * normal.getX(i) + dy * normal.getY(i) + dz * normal.getZ(i);
      const toward = Math.max(0, (along / Math.max(0.05, Math.sqrt(near))) * 0.6 + 0.4);
      const strength = (toward / (near * 2.6 + 0.35)) * 0.55;
      const warmth = THREE.MathUtils.smoothstep(spotZ, -1.5, 1.5);
      glow[i * 2] = (glow[i * 2] ?? 0) + strength * warmth;
      glow[i * 2 + 1] = (glow[i * 2 + 1] ?? 0) + strength * (1 - warmth);
    }
  }
  shape.setAttribute("glow", new THREE.BufferAttribute(glow, 2));
}

export function withGlow(shape: THREE.BufferGeometry, spots: Point[]): THREE.BufferGeometry {
  if (!shape.hasAttribute("glow")) bake(shape, spots);
  return shape;
}

export function glowLight(influence: Influence): THREE.Node<"vec3"> {
  const baked = attribute<"vec2">("glow", "vec2");
  const place = positionLocal.x.mul(0.7).add(positionLocal.z.mul(0.9));
  const pulse = influence.time.mul(0.7).add(place).sin().mul(0.18).add(float(0.82));
  return vec3(1.6, 0.58, 0.15)
    .mul(baked.x)
    .add(vec3(0.34, 0.42, 1.5).mul(baked.y))
    .mul(pulse);
}
