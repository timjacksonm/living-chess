import * as THREE from "three/webgpu";
import {
  mix,
  mx_noise_float,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";
import type { Canopy } from "./canopy.ts";

export interface JungleLight {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
}

export function createLight(toSun: THREE.Vector3, canopy: Canopy): JungleLight {
  const group = new THREE.Group();
  const sun = new THREE.DirectionalLight(0xffd9a0, 11);
  Object.assign(sun, {
    colorNode: uniform(sun.color).mul(sun.intensity).mul(canopy.sunlight(positionWorld)),
  });
  sun.position.copy(toSun).multiplyScalar(30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -16;
  sun.shadow.camera.right = sun.shadow.camera.top = 16;
  sun.shadow.camera.near = 14;
  sun.shadow.camera.far = 52;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 2.4;
  sun.shadow.autoUpdate = false;
  group.add(sun, sun.target);

  const rim = new THREE.DirectionalLight(0x8fc3ea, 1.7);
  rim.position.set(9, 2.6, -16);
  Object.assign(rim, {
    colorNode: uniform(rim.color)
      .mul(rim.intensity)
      .mul(smoothstep(-2.4, -0.5, positionWorld.y)),
  });
  const under = new THREE.DirectionalLight(0x5a8f9c, 1.25);
  under.position.set(8, -10, 14);
  const fill = new THREE.HemisphereLight(0x9cc0ae, 0x2a2016, 0.62);
  group.add(rim, under, fill);
  return { group, sun };
}

export async function createSurroundings(
  renderer: THREE.WebGPURenderer,
  toSun: THREE.Vector3,
): Promise<THREE.Texture> {
  const scene = new THREE.Scene();
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  const facing = normalWorldGeometry.negate();
  const leaves = mx_noise_float(facing.mul(5)).add(mx_noise_float(facing.mul(13)).mul(0.6));
  const gaps = smoothstep(0.35, 0.85, leaves).mul(smoothstep(-0.05, 0.6, facing.y));
  const towards = facing.dot(vec3(toSun.x, toSun.y, toSun.z)).max(0);
  const canopy = mix(
    vec3(0.012, 0.022, 0.012),
    vec3(0.11, 0.19, 0.06),
    smoothstep(-0.2, 1, facing.y),
  );
  const sky = vec3(1.5, 1.75, 1.35).mul(gaps);
  const burst = vec3(9, 7, 4)
    .mul(towards.pow(40))
    .add(vec3(1.1, 0.95, 0.5).mul(towards.pow(6)));
  const cool = vec3(0.05, 0.1, 0.15).mul(smoothstep(0.2, 1, facing.z.negate()));
  const abyss = smoothstep(-0.35, 0.05, facing.y).mul(0.94).add(0.06);
  material.colorNode = canopy.add(sky).add(burst).add(cool).mul(abyss);
  const dome = new THREE.SphereGeometry(20, 48, 32);
  scene.add(new THREE.Mesh(dome, material));
  const generator = new THREE.PMREMGenerator(renderer);
  await renderer.init();
  const target = generator.fromScene(scene, 0.015);
  generator.dispose();
  dome.dispose();
  material.dispose();
  return target.texture;
}
