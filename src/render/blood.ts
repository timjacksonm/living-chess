import * as THREE from "three/webgpu";
import { leavesNoMotion } from "./motion.ts";

const COUNT = 900;
const GRAVITY = 11;
const CREEPING = 0.34;
const STRIDE = 0.035;
const POURING = 5;
const DROPS = 14;

interface Trickle {
  at: THREE.Vector2;
  goal: THREE.Vector2;
  size: number;
  bend: number;
  walked: number;
  shed: number;
  left: number;
}

interface Ground {
  heightAt: (x: number, z: number) => number;
  bleed: (x: number, z: number, radius: number, depth: number) => void;
  waterNear: (x: number, z: number) => { x: number; z: number } | null;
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
  trickle: (from: THREE.Vector3, size: number) => void;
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
  const trickles: Trickle[] = [];
  const ahead = new THREE.Vector2();
  const middle = new THREE.Vector2();
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const stretch = new THREE.Vector3();
  const way = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const random = () => Math.random() * 2 - 1;
  const flow = (one: Trickle, dt: number) => {
    const { at, goal, size, bend } = one;
    const far = at.distanceTo(goal);
    if (far < STRIDE * 2) {
      one.left -= dt;
      for (one.shed += dt * DROPS * 2 * Math.random(); one.shed > 1; one.shed -= 1) {
        middle.copy(goal).add(ahead.set(random(), random()).multiplyScalar(0.04));
        ground.bleed(middle.x, middle.y, 0.04, 0.45 * size);
      }
      return;
    }
    one.walked += CREEPING * dt;
    while (one.walked > STRIDE) {
      one.walked -= STRIDE;
      const angle = 0.9 * Math.sin(bend + far * 5.5) + 0.5 * Math.sin(bend * 3 + far * 13);
      ahead.subVectors(goal, at).normalize().rotateAround(middle.set(0, 0), angle);
      at.addScaledVector(ahead, STRIDE);
      ground.bleed(at.x, at.y, (0.035 + 0.02 * Math.random()) * (0.7 + 0.5 * size), 0.75);
    }
  };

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
    trickle: ({ x, z }, size) => {
      const water = ground.waterNear(x, z);
      if (!water) return;
      trickles.push({
        at: new THREE.Vector2(x, z),
        goal: new THREE.Vector2(water.x, water.z),
        size,
        bend: Math.random() * 9,
        walked: 0,
        shed: 0,
        left: POURING * (1 + size),
      });
    },
    update: (dt) => {
      for (const one of trickles) flow(one, dt);
      for (let i = trickles.length - 1; i >= 0; i--)
        if (trickles[i]!.left <= 0) trickles.splice(i, 1);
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
