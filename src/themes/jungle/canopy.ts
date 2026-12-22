import * as THREE from "three/webgpu";
import { Fn, Loop, float, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import type { Sunlight } from "../../render/shafts.ts";
import { type JungleAssets, shapeOf } from "./assets.ts";

const EXTENT = 38;
const SIZE = 1024;
const TAPS = 72;

export interface Canopy {
  sunlight: Sunlight;
  update: (time: number) => void;
}

export function createCanopy(
  renderer: THREE.WebGPURenderer,
  assets: JungleAssets,
  toSun: THREE.Vector3,
): Canopy {
  const across = new THREE.Vector3(0, 1, 0).cross(toSun).normalize();
  const upward = toSun.clone().cross(across).normalize();
  const mask = bake(renderer, assets);
  const near = uniform(new THREE.Vector2());
  const high = uniform(new THREE.Vector2());
  const sunlight: Sunlight = (point) => {
    const plane = vec2(
      point.dot(vec3(across.x, across.y, across.z)),
      point.dot(vec3(upward.x, upward.y, upward.z)),
    );
    const at = plane.div(EXTENT).add(0.5);
    const low = texture(mask, at.add(near)).level(float(0)).r;
    const tall = texture(mask, at.add(high)).level(float(0)).g;
    const reach = plane.sub(vec2(-0.6, 0.4)).div(vec2(12, 9.6)).length();
    const pool = smoothstep(1.35, 0.35, reach);
    return low.oneMinus().mul(tall.oneMinus()).mul(pool.mul(0.86).add(0.14));
  };
  return {
    sunlight,
    update: (time) => {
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
  blur.fragmentNode = vec4(softened(low.texture, 0.2), softened(tall.texture, 0.62), 0, 1);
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
