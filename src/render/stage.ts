import * as THREE from "three/webgpu";
import {
  dot,
  float,
  getViewPosition,
  interleavedGradientNoise,
  length,
  mix,
  mrt,
  output,
  pass,
  renderOutput,
  rtt,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
  velocity,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { crispen } from "./crispen.ts";
import { steadied } from "./steady.ts";
import { type Shafts, type Sunlight, createShafts } from "./shafts.ts";

const VEIL = 0.3;
const OCCLUSION = 0.36;
const normalsFromDepth = null as unknown as THREE.Node;

export interface Stage {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  compose: (toSun: THREE.Vector3, beams: Sunlight) => void;
  prepare: (onProgress: (share: number) => void) => Promise<void>;
  drawn: () => Promise<void>;
  setPixelRatio: (ratio: number) => void;
  detail: () => number;
  setDetail: (share: number) => void;
  resize: (width: number, height: number) => void;
  render: (time: number) => void;
}

export async function createStage(canvas: HTMLCanvasElement): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: false,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 400);
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  let shafts: Shafts | null = null;
  let detail = 1;
  let refine: (share: number) => void = () => undefined;
  let prepare: Stage["prepare"] = () => Promise.resolve();

  return {
    renderer,
    scene,
    camera,
    compose: (toSun, beams) => {
      const scenePass = pass(scene, camera);
      const buffers = mrt({ output, velocity });
      buffers.setBlendMode("velocity", new THREE.BlendMode(THREE.NormalBlending));
      scenePass.setMRT(buffers);
      const color = scenePass.getTextureNode("output");
      const depth = scenePass.getTextureNode("depth");
      const motion = scenePass.getTextureNode("velocity");

      const unproject = uniform(camera.projectionMatrixInverse);
      const toWorld = uniform(camera.matrixWorld);
      const occlusion = ao(depth, normalsFromDepth, camera);
      occlusion.radius.value = 0.7;
      occlusion.thickness.value = 1;
      occlusion.samples.value = 10;
      occlusion.useTemporalFiltering = true;
      const contact = mix(float(1), occlusion.getTextureNode().r, 0.9).max(0.36);

      shafts = createShafts(depth, camera, toSun, beams);
      const seen = getViewPosition(screenUV, depth.sample(screenUV).r, unproject);
      const around = smoothstep(16, 32, toWorld.mul(vec4(seen, 1)).xyz.length());
      const haze = vec3(1, 0.67, 0.31)
        .mul(shafts.glow)
        .mul(mix(VEIL, 1, around))
        .mul(0.17);
      const lit = color.rgb.mul(mix(contact, 1, around)).add(haze);

      const small = rtt(vec4(lit, 1));
      const steady = steadied(small, depth, motion, camera);
      refine = (share) => {
        scenePass.setResolutionScale(share);
        small.setResolutionScale(share);
        occlusion.resolutionScale = OCCLUSION * share;
        shafts?.setDetail(share);
      };
      refine(detail);
      prepare = async (onProgress) => {
        const size = renderer.getDrawingBufferSize(new THREE.Vector2());
        scenePass.setSize(size.x, size.y);
        renderer.setRenderTarget(scenePass.renderTarget);
        renderer.setMRT(buffers);
        const everyone: { object: THREE.Object3D; visible: boolean; frustumCulled: boolean }[] = [];
        scene.traverse((object) => {
          const { visible, frustumCulled } = object;
          everyone.push({ object, visible, frustumCulled });
          object.visible = true;
          object.frustumCulled = false;
        });
        try {
          await renderer.compileAsync(scene, camera, null, ({ loaded, total }) => {
            onProgress(loaded / total);
          });
        } finally {
          for (const { object, ...was } of everyone) Object.assign(object, was);
          renderer.setRenderTarget(null);
          renderer.setMRT(null);
        }
      };
      const inner = screenUV.clamp(vec2(2).div(screenSize), vec2(1).sub(vec2(2).div(screenSize)));
      const picture = steady.getTextureNode();
      const glow = bloom(picture.sample(inner), 0.22, 0.4, 1);
      glow.setResolutionScale(0.25);
      const mapped = renderOutput(vec4(crispen(picture, 0.2).add(glow.rgb), 1)).rgb;

      const luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
      const split = mix(
        vec3(0.42, 0.52, 0.56),
        vec3(0.56, 0.51, 0.42),
        smoothstep(0.05, 0.75, luma),
      );
      const toned = mix(mapped, mapped.mul(split.mul(2)), 0.35);
      const rich = mix(vec3(luma), toned, 1.16);
      const contrasted = mix(rich, rich.mul(rich).mul(float(3).sub(rich.mul(2))), 0.35).max(0);
      const centered = screenUV.sub(0.5).mul(vec2(1.25, 1));
      const vignette = smoothstep(0.95, 0.3, length(centered)).mul(0.3).add(0.7);
      const grain = interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.012);
      pipeline.outputNode = vec4(contrasted.mul(vignette).add(grain), 1);
      pipeline.needsUpdate = true;
    },
    prepare: (onProgress) => prepare(onProgress),
    drawn: async () => {
      const { device } = renderer.backend as unknown as { device?: GPUDevice };
      await device?.queue.onSubmittedWorkDone();
    },
    setPixelRatio: (ratio) => {
      renderer.setPixelRatio(ratio);
    },
    detail: () => detail,
    setDetail: (share) => {
      detail = share;
      refine(share);
    },
    resize: (width, height) => {
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    render: (time) => {
      shafts?.update(time);
      pipeline.render();
    },
  };
}
