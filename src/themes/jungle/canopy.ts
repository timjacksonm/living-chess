import * as THREE from "three/webgpu";
import {
  Fn,
  Loop,
  float,
  mx_noise_float,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { Sunlight } from "../../render/shafts.ts";
import { type JungleAssets, shapeOf } from "./assets.ts";
import type { Influence } from "./influence.ts";

const EXTENT = 38;
const SIZE = 1024;
const TAPS = 72;
const GAP = { ground: 1.7, haze: 1.26 };
const PARTING = 0.6;
const BEAMS = [
  [-6.6, 3.1, 0.95, 1],
  [-5.1, 4.4, 0.4, 0.8],
  [-7.9, 1.2, 0.35, 0.6],
  [-1.9, 5.6, 1.25, 1],
  [-0.2, 6.6, 0.45, 0.75],
  [2.9, 4.2, 0.55, 0.7],
  [5.8, 5.3, 1.05, 0.95],
  [7.3, 3.4, 0.4, 0.7],
  [-3.4, -1.2, 0.5, 0.45],
  [1.1, 0.7, 0.7, 0.4],
  [5.2, -1.9, 0.6, 0.55],
  [-6.2, -3.9, 0.7, 0.7],
  [0.4, -5.2, 0.9, 0.7],
  [6.9, -4.6, 0.5, 0.7],
] as const;

export interface Canopy {
  sunlight: Sunlight;
  beams: Sunlight;
  part: (over: { x: number; z: number } | null) => void;
  update: (time: number, dt: number) => void;
}

export function createCanopy(
  renderer: THREE.WebGPURenderer,
  assets: JungleAssets,
  { sun: toSun, sky }: Influence,
): Canopy {
  const across = new THREE.Vector3(0, 1, 0).cross(toSun).normalize();
  const upward = toSun.clone().cross(across).normalize();
  const mask = bake(renderer, assets);
  const near = uniform(new THREE.Vector2());
  const high = uniform(new THREE.Vector2());
  const gap = uniform(new THREE.Vector2());
  const parted = uniform(0);
  const below = new THREE.Vector3();
  let parting = 0;
  const seenFromSun = (point: THREE.Node<"vec3">) =>
    vec2(
      point.dot(vec3(across.x, across.y, across.z)),
      point.dot(vec3(upward.x, upward.y, upward.z)),
    );
  const opening = (plane: THREE.Node<"vec2">, radius: number, full: number) =>
    smoothstep(radius, radius * full, plane.sub(gap).length()).mul(parted);
  const beams: Sunlight = (point) => {
    const plane = seenFromSun(point);
    const steady = texture(mask, plane.div(EXTENT).add(0.5).add(high)).level(float(0)).b;
    return steady.max(opening(plane, GAP.haze, 0.1).mul(0.75)).mul(sky.sunshine);
  };
  const sunlight: Sunlight = (point) => {
    const plane = seenFromSun(point);
    const at = plane.div(EXTENT).add(0.5);
    const low = texture(mask, at.add(near)).level(float(0)).r;
    const tall = texture(mask, at.add(high)).level(float(0)).g;
    const reach = plane.sub(vec2(-0.6, 0.4)).div(vec2(12, 9.6)).length();
    const pool = smoothstep(1.35, 0.35, reach);
    const dappled = low.oneMinus().mul(tall.oneMinus()).mul(pool.mul(0.86).add(0.14));
    return dappled.max(opening(plane, GAP.ground, 0.5).mul(low.mul(-0.4).add(1.3)));
  };
  return {
    sunlight,
    beams,
    part: (over) => {
      parting = over ? 1 : 0;
      if (over) below.set(over.x, 0.3, over.z);
      if (over) gap.value.set(below.dot(across), below.dot(upward));
    },
    update: (time, dt) => {
      parted.value += (parting - parted.value) * (1 - Math.exp(-dt * PARTING));
      near.value.set(
        (Math.sin(time * 0.37) * 0.2 + Math.sin(time * 0.93) * 0.07) / EXTENT,
        (Math.cos(time * 0.29) * 0.16 + Math.sin(time * 1.17) * 0.05) / EXTENT,
      );
      high.value.set(
        (Math.sin(time * 0.19 + 2) * 0.45) / EXTENT,
        (Math.cos(time * 0.23 + 1) * 0.4) / EXTENT,
      );
    },
  };
}

function bake(renderer: THREE.WebGPURenderer, assets: JungleAssets): THREE.Texture {
  const options = { type: THREE.HalfFloatType, depthBuffer: false };
  const camera = new THREE.OrthographicCamera(
    -EXTENT / 2,
    EXTENT / 2,
    EXTENT / 2,
    -EXTENT / 2,
    1,
    60,
  );
  camera.position.z = 30;
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, toneMapped: false });
  material.colorNode = vec3(1);
  const layers = [
    { count: 260, size: 1.5, seed: 7, open: 0.1 },
    { count: 210, size: 2.5, seed: 91, open: 0.12 },
  ].map((layer) => {
    const target = new THREE.RenderTarget(SIZE, SIZE, options);
    const scene = scatter(assets, layer, material);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    scene.traverse((object) => {
      if (object instanceof THREE.InstancedMesh) object.dispose();
    });
    return target;
  });
  const [low, tall] = layers;
  if (!low || !tall) throw new Error("the canopy needs two layers");
  const softened = (source: THREE.Texture, radius: number) =>
    Fn(() => {
      const sum = float(0).toVar();
      Loop(TAPS, ({ i }) => {
        const turn = float(i).mul(2.39996);
        const reach = float(i)
          .add(0.5)
          .div(TAPS)
          .sqrt()
          .mul(radius / EXTENT);
        const spot = uv().add(vec2(turn.cos(), turn.sin()).mul(reach));
        sum.addAssign(texture(source, spot).level(float(0)).r);
      });
      return sum.div(TAPS);
    })();
  const blur = new THREE.NodeMaterial();
  const beams = Fn(() => {
    const plane = uv().sub(0.5).mul(EXTENT).toVar();
    const ragged = plane.add(
      vec2(mx_noise_float(plane.mul(1.3)), mx_noise_float(plane.mul(1.3).add(40))).mul(0.3),
    );
    const total = float(0).toVar();
    for (const [x, y, radius, strength] of BEAMS)
      total.addAssign(
        smoothstep(radius, radius * 0.25, ragged.sub(vec2(x, y)).length()).mul(strength),
      );
    const threads = smoothstep(-0.55, 0.5, mx_noise_float(plane.mul(3.4)));
    return total.min(1).mul(threads);
  })();
  blur.fragmentNode = vec4(softened(low.texture, 0.2), softened(tall.texture, 0.62), beams, 1);
  const mask = new THREE.RenderTarget(SIZE, SIZE, options);
  const quad = new THREE.QuadMesh(blur);
  renderer.setRenderTarget(mask);
  quad.render(renderer);
  renderer.setRenderTarget(null);
  for (const target of layers) target.dispose();
  material.dispose();
  blur.dispose();
  return mask.texture;
}

function scatter(
  assets: JungleAssets,
  layer: { count: number; size: number; seed: number; open: number },
  material: THREE.Material,
): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  let seed = layer.seed;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const dummy = new THREE.Object3D();
  for (const name of ["taro_0", "broad_0", "fern_0"]) {
    const mesh = new THREE.InstancedMesh(shapeOf(assets, name), material, layer.count);
    for (let i = 0; i < mesh.count; i++) {
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 60; tries++) {
        x = (random() * 2 - 1) * 18;
        y = (random() * 2 - 1) * 18;
        const opening = Math.hypot(x / 11.5, y / 9.2);
        if (random() < Math.min(1, Math.max(layer.open, (opening - 0.75) * 1.4))) break;
      }
      dummy.position.set(x, y, random() * 4);
      dummy.rotation.set(
        Math.PI / 2 + random() * 0.9 - 0.45,
        random() * 6.28,
        random() * 0.9 - 0.45,
      );
      dummy.scale.setScalar(layer.size * (0.6 + random() * 0.7));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  return scene;
}
