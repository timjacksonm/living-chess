import type * as THREE from "three/webgpu";
import {
  Fn,
  If,
  exp,
  float,
  getViewPosition,
  int,
  ivec2,
  max,
  min,
  mix,
  perspectiveDepthToViewZ,
  screenSize,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import TAAUNode from "three/addons/tsl/display/TAAUNode.js";

type Vec2 = THREE.Node<"vec2">;
type Vec3 = THREE.Node<"vec3">;

interface Workings {
  beautyNode: THREE.TextureNode;
  _jitterOffset: THREE.Node<"vec2">;
  _historyRenderTarget: THREE.RenderTarget;
  _resolveMaterial: THREE.NodeMaterial;
  _previousDepthNode: THREE.TextureNode;
  _previousCameraWorldMatrix: THREE.UniformNode<"mat4", THREE.Matrix4>;
  _previousCameraProjectionMatrixInverse: THREE.UniformNode<"mat4", THREE.Matrix4>;
  _cameraWorldMatrixInverse: THREE.UniformNode<"mat4", THREE.Matrix4>;
}

const STILL = 0.05;
const MOVING = 0.16;
const BARED = 0.4;
const WIDTH = 2.29;
const AROUND = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y] as const));
const CORNERS = AROUND.filter(([x, y]) => x !== 0 && y !== 0);

const luminous = (color: Vec3) => max(color.r, max(color.g, color.b));
const squeezed = (color: Vec3): Vec3 => color.div(luminous(color).add(1));
const released = (color: Vec3): Vec3 => color.div(luminous(color).oneMinus().max(0.002));

function remembered(history: THREE.TextureNode, at: Vec2): Vec3 {
  const spot = at.mul(screenSize);
  const middle = spot.sub(0.5).floor().add(0.5).toVar();
  const f = spot.sub(middle).toVar();
  const before = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5));
  const here = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1);
  const next = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5));
  const after = f.mul(f).mul(f.mul(0.5).sub(0.5));
  const both = here.add(next).toVar();
  const first = middle.sub(1).div(screenSize).toVar();
  const center = middle.add(next.div(both)).div(screenSize).toVar();
  const last = middle.add(2).div(screenSize).toVar();
  const read = (x: THREE.Node<"float">, y: THREE.Node<"float">, share: THREE.Node<"float">) =>
    vec4(history.sample(vec2(x, y)).level(float(0)).rgb, 1).mul(share);
  const sum = read(center.x, first.y, both.x.mul(before.y))
    .add(read(first.x, center.y, before.x.mul(both.y)))
    .add(read(center.x, center.y, both.x.mul(both.y)))
    .add(read(last.x, center.y, after.x.mul(both.y)))
    .add(read(center.x, last.y, both.x.mul(after.y)));
  return sum.rgb.div(sum.a).max(0);
}

class SteadyNode extends TAAUNode {
  override setup(builder: THREE.NodeBuilder) {
    const shown = super.setup(builder) as THREE.Node;
    const inner = this as unknown as Workings;
    const history = texture(inner._historyRenderTarget.texture);
    const jitter = inner._jitterOffset;
    const { beautyNode } = inner;
    const { near, far } = this.camera as THREE.PerspectiveCamera;
    const distanceBefore = (at: Vec2) => {
      const deep = inner._previousDepthNode.sample(at).r;
      const seen = getViewPosition(at, deep, inner._previousCameraProjectionMatrixInverse);
      const place = inner._previousCameraWorldMatrix.mul(vec4(seen, 1));
      return inner._cameraWorldMatrixInverse.mul(place).z.negate();
    };
    const { depthNode, velocityNode } = this as unknown as Record<string, THREE.TextureNode>;
    inner._resolveMaterial.fragmentNode = Fn(() => {
      const at = uv();
      const size = vec2(beautyNode.size(int(0)) as unknown as Vec2).toVar();
      const inside = at.mul(size).toVar();
      const tap = inside.sub(jitter.add(0.5)).round().toVar();

      const nearest = depthNode!.load(ivec2(tap)).r.toVar();
      const from = tap.toVar();
      for (const [x, y] of CORNERS) {
        const beside = tap.add(vec2(x, y));
        const deep = depthNode!.load(ivec2(beside)).r.toVar();
        If(deep.lessThan(nearest), () => {
          nearest.assign(deep);
          from.assign(beside);
        });
      }
      const moved = velocityNode!.load(ivec2(from)).xy.mul(vec2(0.5, -0.5)).toVar();
      const past = at.sub(moved).toVar();

      const finer = screenSize.x.div(size.x).max(1).toVar();
      const narrow = finer.mul(WIDTH);
      const sum = vec4(0).toVar();
      const mean = vec3(0).toVar();
      const square = vec3(0).toVar();
      const lowest = vec3(1).toVar();
      const highest = vec3(0).toVar();
      for (const [x, y] of AROUND) {
        const spot = tap.add(vec2(x, y));
        const color = squeezed(beautyNode.load(ivec2(spot)).rgb.max(0)).toVar();
        const off = inside.sub(spot.add(jitter).add(0.5));
        const weight = exp(off.dot(off).mul(narrow).negate()).toVar();
        sum.addAssign(vec4(color, 1).mul(weight));
        mean.addAssign(color.div(9));
        square.addAssign(color.mul(color).div(9));
        lowest.assign(min(lowest, color));
        highest.assign(max(highest, color));
      }
      const fresh = sum.rgb.div(sum.a.max(1e-5)).toVar();
      const pace = moved.mul(screenSize).length().toVar();
      const spread = square.sub(mean.mul(mean)).max(0).sqrt();
      const room = spread.mul(smoothstep(0, 3, pace).mul(-0.35).add(1.25));
      const old = squeezed(remembered(history, past));
      const kept = old.clamp(max(lowest, mean.sub(room)), min(highest, mean.add(room)));
      const here = perspectiveDepthToViewZ(nearest, float(near), float(far)).negate();
      const behind = here.sub(distanceBefore(past)).div(here);
      const bared = smoothstep(0.015, 0.05, behind).toVar();
      const gone = past.x
        .lessThan(0)
        .or(past.x.greaterThan(1))
        .or(past.y.lessThan(0))
        .or(past.y.greaterThan(1));
      const trust = sum.a.div(1.6).min(1);
      const share = smoothstep(0, 6, pace)
        .mul(MOVING - STILL)
        .add(STILL)
        .mul(trust);
      const known = mix(kept, mean, bared);
      const weight = gone.select(float(1), max(share, bared.mul(BARED)));
      return vec4(released(mix(known, fresh, weight)), 1);
    })();
    return shown;
  }
}

export const steadied = (
  picture: THREE.TextureNode,
  depth: THREE.TextureNode,
  motion: THREE.TextureNode,
  camera: THREE.Camera,
) => new SteadyNode(picture, depth, motion, camera);
