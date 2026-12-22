import * as THREE from "three/webgpu";
import { leavesNoMotion } from "./motion.ts";

const COUNT = 900;
const GRAVITY = 11;

interface Ground {
  heightAt: (x: number, z: number) => number;
  bleed: (x: number, z: number, radius: number, depth: number) => void;
}

export interface Burst {
  at: THREE.Vector3;
  towards: THREE.Vector3;
  speed: number;
  spread: number;
  count: number;
  size: number;
}

export interface Blood {
  mesh: THREE.InstancedMesh;
  spray: (burst: Burst) => void;
  update: (dt: number) => void;
}

export function createBlood(ground: Ground): Blood {
  const material = new THREE.MeshPhysicalNodeMaterial({
    color: 0x5c0705,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });
  material.mrtNode = leavesNoMotion;
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  const drops = Array.from({ length: COUNT }, () => ({
    at: new THREE.Vector3(),
    going: new THREE.Vector3(),
    size: 0,
  }));
  let alive = 0;
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const stretch = new THREE.Vector3();
  const way = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const random = () => Math.random() * 2 - 1;

  return {
    mesh,
    spray: ({ at, towards, speed, spread, count, size }) => {
      for (let i = 0; i < count && alive < COUNT; i++) {
        const drop = drops[alive];
        if (!drop) return;
        alive += 1;
        way.set(random(), random(), random()).multiplyScalar(spread);
        drop.at.copy(at).addScaledVector(way, 0.05);
        drop.going
          .copy(towards)
          .add(way)
          .multiplyScalar(speed * (0.45 + Math.random() * 0.75));
        drop.size = size * (0.35 + Math.random() ** 3 * 1.3);
      }
    },
    update: (dt) => {
      if (alive === 0 && mesh.count === 0) return;
      for (let i = alive - 1; i >= 0; i--) {
        const drop = drops[i];
        if (!drop) continue;
        drop.going.y -= GRAVITY * dt;
        drop.going.multiplyScalar(1 - dt * 0.9);
        drop.at.addScaledVector(drop.going, dt);
        if (drop.at.y > ground.heightAt(drop.at.x, drop.at.z) && drop.at.y > -4) continue;
        if (drop.at.y > -1) ground.bleed(drop.at.x, drop.at.z, 0.016 + drop.size * 6, 0.6);
        alive -= 1;
        const last = drops[alive];
        if (last) {
          drops[i] = last;
          drops[alive] = drop;
        }
      }
      for (let i = 0; i < alive; i++) {
        const drop = drops[i];
        if (!drop) continue;
        const fast = drop.going.length();
        turn.setFromUnitVectors(up, way.copy(drop.going).divideScalar(Math.max(fast, 1e-4)));
        const long = 1 + Math.min(1.4, fast * 0.3);
        stretch.set(drop.size / Math.sqrt(long), drop.size * long, drop.size / Math.sqrt(long));
        mesh.setMatrixAt(i, matrix.compose(drop.at, turn, stretch));
      }
      mesh.count = alive;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
