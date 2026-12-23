import * as THREE from "three/webgpu";
import {
  Fn,
  Loop,
  exp,
  float,
  getViewPosition,
  interleavedGradientNoise,
  mx_noise_float,
  perspectiveDepthToViewZ,
  rtt,
  screenCoordinate,
  screenSize,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

export type Sunlight = (point: THREE.Node<"vec3">) => THREE.Node<"float">;

const STEPS = 14;
const TAPS = 7;
const MARCHED = 0.3;
const GATHERED = 0.5;
const REACH = 15.5;
const CENTER = [0, 2.5, 0] as const;

export interface Shafts {
  glow: THREE.Node<"float">;
  update: (time: number) => void;
  setDetail: (share: number) => void;
}

export function createShafts(
  depth: THREE.TextureNode,
  camera: THREE.PerspectiveCamera,
  toSun: THREE.Vector3,
  beams: Sunlight,
): Shafts {
  const unproject = uniform(camera.projectionMatrixInverse);
  const toWorld = uniform(camera.matrixWorld);
  const frame = uniform(0);
  const time = uniform(0);
  const middle = vec3(...CENTER);

  const march = Fn(() => {
    const at = uv();
    const view = getViewPosition(at, depth.sample(at).r, unproject);
    const surface = toWorld.mul(vec4(view, 1)).xyz.toVar();
    const eye = toWorld.mul(vec4(0, 0, 0, 1)).xyz.toVar();
    const span = surface.sub(eye);
    const far = span.length().toVar();
    const ray = span.div(far).toVar();

    const back = eye.sub(middle);
    const along = back.dot(ray);
    const gap = along.mul(along).sub(back.dot(back).sub(REACH * REACH));
    const half = gap.max(0).sqrt();
    const enter = along.negate().sub(half).max(0).toVar();
    const leave = along.negate().add(half).min(far).toVar();
    const stride = leave.sub(enter).max(0).div(STEPS).toVar();
    const jitter = interleavedGradientNoise(screenCoordinate.xy.add(frame.mul(5.588238)));
    const total = float(0).toVar();
    Loop(STEPS, ({ i }) => {
      const point = eye.add(ray.mul(enter.add(stride.mul(float(i).add(jitter))))).toVar();
      const edge = smoothstep(REACH, REACH * 0.45, point.sub(middle).length());
      const low = exp(point.y.max(0).mul(-0.13)).mul(smoothstep(-3.5, 0.5, point.y));
      const drift = mx_noise_float(point.mul(0.42).add(vec3(time.mul(0.11), time.mul(-0.03), 0)));
      const haze = edge.mul(low).mul(drift.mul(0.75).add(0.7).max(0.05));
      const apart = smoothstep(2, 14, point.sub(eye).length());
      total.addAssign(beams(point).mul(apart).mul(haze).mul(stride));
    });
    const toward = ray.dot(vec3(toSun.x, toSun.y, toSun.z)).max(0);
    return vec4(total.mul(toward.pow(3).mul(1.4).add(0.55)), 0, 0, 1);
  });

  const raw = rtt(march(), null, null, { resolutionScale: MARCHED });
  const range = uniform(new THREE.Vector2(camera.near, camera.far));
  const away = (at: THREE.Node<"vec2">) =>
    perspectiveDepthToViewZ(depth.sample(at).r, range.x, range.y).negate();
  const gather = Fn(() => {
    const at = uv();
    const here = away(at).toVar();
    const texel = vec2(1).div(screenSize.mul(MARCHED / GATHERED));
    const spin = interleavedGradientNoise(screenCoordinate.xy.add(frame.mul(5.588238))).mul(6.283);
    const sum = float(0).toVar();
    const share = float(0).toVar();
    Loop(TAPS, ({ i }) => {
      const turn = float(i).mul(2.39996).add(spin);
      const reach = float(i).add(0.5).div(TAPS).sqrt().mul(3.2);
      const spot = at.add(vec2(turn.cos(), turn.sin()).mul(texel).mul(reach));
      const alike = away(spot).sub(here).abs().div(here).mul(-22).exp().add(0.0005);
      sum.addAssign(raw.sample(spot).r.mul(alike));
      share.addAssign(alike);
    });
    return vec4(sum.div(share), 0, 0, 1);
  });
  const gathered = rtt(gather(), null, null, { resolutionScale: GATHERED });
  return {
    glow: gathered.r,
    setDetail: (share) => {
      raw.setResolutionScale(MARCHED * share);
      gathered.setResolutionScale(GATHERED * share);
    },
    update: (now) => {
      frame.value = (frame.value + 1) % 64;
      time.value = now;
    },
  };
}
