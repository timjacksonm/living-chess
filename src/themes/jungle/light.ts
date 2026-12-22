import * as THREE from "three/webgpu";
import { positionWorld, smoothstep, uniform } from "three/tsl";
import type { Canopy } from "./canopy.ts";
import type { Forest } from "./forest.ts";
import type { Influence } from "./influence.ts";

const FILL = 0.62;
const MIDDLE = new THREE.Vector3(0, 3, 0);

export interface JungleLight {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
}

export function createLight({ sun: toSun, sky }: Influence, canopy: Canopy): JungleLight {
  const group = new THREE.Group();
  const sun = new THREE.DirectionalLight(0xffd9a0, 11);
  Object.assign(sun, {
    colorNode: uniform(sun.color)
      .mul(sun.intensity)
      .mul(canopy.sunlight(positionWorld))
      .mul(sky.sunshine),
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

  const rim = new THREE.DirectionalLight(0xb6d3b2, 1.5);
  rim.position.set(9, 2.6, -16);
  Object.assign(rim, {
    colorNode: uniform(rim.color)
      .mul(rim.intensity)
      .mul(smoothstep(-2.4, -0.5, positionWorld.y)),
  });
  const under = new THREE.DirectionalLight(0x5f8f63, 1.15);
  under.position.set(8, -10, 14);
  const fill = new THREE.HemisphereLight(0x9cc0ae, 0x2a2016, FILL);
  Object.assign(fill, {
    colorNode: uniform(fill.color).mul(sky.cloud.mul(0.95).add(sky.flash.mul(1.8)).add(FILL)),
  });
  group.add(rim, under, fill);
  return { group, sun };
}

export async function createSurroundings(
  renderer: THREE.WebGPURenderer,
  { group, beams }: Forest,
): Promise<THREE.Texture> {
  const scene = new THREE.Scene();
  scene.add(group);
  beams.visible = false;
  const generator = new THREE.PMREMGenerator(renderer);
  await renderer.init();
  const target = generator.fromScene(scene, 0.015, 0.5, 400, { position: MIDDLE });
  generator.dispose();
  beams.visible = true;
  return target.texture;
}
