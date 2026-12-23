import * as THREE from "three/webgpu";
import {
  float,
  instancedDynamicBufferAttribute,
  positionGeometry,
  smoothstep,
  texture,
  vec2,
  vec4,
} from "three/tsl";
import { type JungleAssets, SPAN } from "./assets.ts";
import { type Course, courseOf } from "./course.ts";
import type { Influence } from "./influence.ts";
import { BEAT, LEDGER, MOST, createRunoff, densityOf, widthOf } from "./runoff.ts";

export const WATER_LEVEL = -0.075;
const SIZE = 1024;
const DROP = 0.04;
const PACE = 0.62;

export interface Current {
  dye: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  fallen: (age: THREE.Node<"float">) => THREE.Node<"float">;
  bleed: (x: number, z: number, radius: number, depth: number) => void;
  waterNear: Course["waterNear"];
  update: (renderer: THREE.WebGPURenderer, dt: number) => void;
}

export function createCurrent({ heightAt }: JungleAssets, influence: Influence): Current {
  const course = courseOf(heightAt, WATER_LEVEL, PACE);
  const runoff = createRunoff(course);
  const target = new THREE.RenderTarget(SIZE, SIZE, {
    type: THREE.HalfFloatType,
    format: THREE.RedFormat,
    depthBuffer: false,
  });
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;

  const spots = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  spots.setUsage(THREE.DynamicDrawUsage);
  const parcel = instancedDynamicBufferAttribute<"vec4">(spots, "vec4");
  const material = new THREE.NodeMaterial();
  material.blending = THREE.CustomBlending;
  material.blendSrc = material.blendDst = THREE.OneFactor;
  material.side = THREE.DoubleSide;
  material.transparent = true;
  material.depthTest = material.depthWrite = false;
  const corner = positionGeometry.xy;
  const place = parcel.xy.add(corner.mul(parcel.z)).div(SPAN / 2);
  material.vertexNode = vec4(place.x, place.y.negate(), 0, 1);
  material.fragmentNode = vec4(smoothstep(1, 0, corner.length()).mul(parcel.w), 0, 0, 1);
  const cloud = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), material, MOST);
  cloud.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(cloud);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let clear = false;

  const ledger = new THREE.DataTexture(runoff.ledger, LEDGER, 1, THREE.RedFormat, THREE.FloatType);
  ledger.magFilter = ledger.minFilter = THREE.LinearFilter;
  ledger.wrapS = THREE.RepeatWrapping;

  return {
    dye: (xz) => texture(target.texture, influence.fieldUv(xz)).level(float(0)).r,
    fallen: (age) => {
      const slot = influence.time.sub(age).div(BEAT).add(0.5).div(LEDGER).fract();
      return texture(ledger, vec2(slot, 0.5)).level(float(0)).r;
    },
    bleed: (x, z, radius, depth) => {
      const amount = depth * Math.min(1.5, (radius / DROP) ** 2);
      if (course.isWet(x, z)) runoff.pour(x, z, amount);
      else {
        influence.bleed(x, z, radius, depth);
        runoff.stain(x, z, amount);
      }
    },
    waterNear: course.waterNear,
    update: (renderer, dt) => {
      runoff.update(dt, influence.time.value, influence.sky.rain.value);
      ledger.needsUpdate = true;
      const { parcels } = runoff;
      if (parcels.length === 0 && clear) return;
      clear = parcels.length === 0;
      spots.setXYZW(0, 0, 0, 0, 0);
      for (const [i, one] of parcels.entries())
        spots.setXYZW(i, one.x, one.z, widthOf(one) * 1.6, densityOf(one));
      spots.needsUpdate = true;
      cloud.count = Math.max(1, parcels.length);
      const bound = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(bound);
    },
  };
}
