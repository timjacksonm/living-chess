import * as THREE from "three/webgpu";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";

export const thinning = MeshoptSimplifier.ready;

export function thinned(
  shape: THREE.BufferGeometry,
  share: number,
  error = 0.02,
  outline: "kept" | "free" = "free",
): THREE.BufferGeometry {
  const position = shape.getAttribute("position");
  const index = shape.getIndex();
  if (!index) throw new Error("the shape has no index");
  const points = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++)
    points.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  const target = Math.floor((index.count * share) / 3) * 3;
  const [kept] = MeshoptSimplifier.simplify(
    new Uint32Array(index.array),
    points,
    3,
    target,
    error,
    outline === "kept" ? ["LockBorder"] : [],
  );
  const thin = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes))
    thin.setAttribute(name, attribute);
  thin.setIndex(new THREE.BufferAttribute(kept, 1));
  return thin;
}
