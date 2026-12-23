import * as THREE from "three/webgpu";
import {
  attribute,
  bitangentView,
  cameraPosition,
  float,
  hash,
  instanceIndex,
  length,
  mix,
  mx_noise_float,
  normalLocal,
  normalView,
  normalize,
  positionLocal,
  positionWorld,
  smoothstep,
  tangentView,
  texture,
  transformNormalToView,
  uniformArray,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import { detail } from "../../render/detail.ts";
import { leavesNoMotion } from "../../render/motion.ts";
import { type JungleAssets, LOWEST, RELIEF, shapeOf } from "./assets.ts";
import { type Current, WATER_LEVEL } from "./current.ts";
import type { Influence } from "./influence.ts";

const EDGE = 8.9;

type Flow = (offset: THREE.Node<"vec2">) => THREE.Node<"float">;

interface Reach {
  depth: (bent: THREE.Node<"vec2">) => THREE.Node<"float">;
  dye: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  rush?: { flow: Flow; haste: THREE.Node<"float"> };
}

const pull = (flow: Flow) => {
  const here = flow(vec2(0));
  return vec2(flow(vec2(0.012, 0)).sub(here), flow(vec2(0, 0.02)).sub(here)).mul(1.5);
};

function flowing(
  time: THREE.Node<"float">,
  across: THREE.Node<"float">,
  clock: THREE.Node<"float">,
  loose: THREE.Node<"float">,
): Flow {
  return (offset) => {
    const t = clock.sub(time).add(offset.y);
    const u = across
      .add(offset.x)
      .add(mx_noise_float(vec3(across.mul(2.2), t.mul(1.4), 6.6)).mul(loose.mul(0.22).add(0.05)));
    return mx_noise_float(vec3(u.mul(6), t.mul(3.1), 1.7))
      .mul(0.75)
      .add(mx_noise_float(vec3(u.mul(17), t.mul(6.5), 4.1)).mul(0.5))
      .add(mx_noise_float(vec3(u.mul(41), t.mul(17), 9.3)).mul(0.3));
  };
}

const levelAt = (assets: JungleAssets, bent: THREE.Node<"vec2">) =>
  texture(assets.maps.field_level, bent).r.mul(RELIEF).add(LOWEST);

export function createWater(
  assets: JungleAssets,
  influence: Influence,
  current: Current,
): THREE.Mesh {
  const material = streamMaterial(assets, influence, {
    depth: (bent) => float(WATER_LEVEL).sub(levelAt(assets, bent)).max(0),
    dye: current.dye,
  });
  const geometry = new THREE.PlaneGeometry(EDGE * 2, EDGE * 2, 1, 1).rotateX(-Math.PI / 2);
  geometry.translate(0, WATER_LEVEL, 0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function createBrook(assets: JungleAssets, influence: Influence, current: Current): THREE.Mesh {
  const state = attribute<"vec4">("color", "vec4");
  const across = uv().x;
  const clock = uv().y.oneMinus();
  const haste = state.y;
  const away = smoothstep(EDGE - 0.05, EDGE + 0.1, positionLocal.x);
  const flow = flowing(influence.time, across, clock, float(0));
  const spread = smoothstep(0, 3.2, clock);
  const wander = mx_noise_float(vec3(clock.sub(influence.time).mul(0.8), 3.1, 0)).mul(0.13);
  const aside = across.sub(wander.add(0.5)).div(mix(float(0.12), float(0.3), spread));
  const cloud = current
    .fallen(clock.sub(0.13).max(0))
    .add(current.fallen(clock))
    .add(current.fallen(clock.add(0.13)))
    .mul(-0.6)
    .exp()
    .oneMinus()
    .mul(aside.mul(aside).negate().exp())
    .mul(mix(float(1.3), float(0.75), spread));
  const material = streamMaterial(assets, influence, {
    depth: (bent) =>
      mix(float(WATER_LEVEL).sub(levelAt(assets, bent)).max(0), state.x.mul(0.25), away),
    dye: (xz) => mix(current.dye(xz), cloud, away),
    rush: { flow, haste },
  });
  const strands = smoothstep(-0.5, 0.4, flow(vec2(0)));
  material.transparent = true;
  material.depthWrite = false;
  material.opacityNode = smoothstep(strands.mul(0.6), strands.mul(0.6).add(0.4), state.w);
  material.mrtNode = leavesNoMotion;
  const mesh = new THREE.Mesh(shapeOf(assets, "brook"), material);
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  return mesh;
}

function streamMaterial(
  assets: JungleAssets,
  influence: Influence,
  { depth: depthOf, dye: dyeAt, rush }: Reach,
): THREE.MeshPhysicalNodeMaterial {
  const { maps } = assets;
  const xz = positionLocal.xz;
  const { time } = influence;
  const drift = time.mul(0.12);
  const lift = (p: THREE.Node<"vec2">) =>
    mx_noise_float(vec3(p.x.mul(5).sub(drift.mul(3)), p.y.mul(5), time.mul(0.5)))
      .mul(0.6)
      .add(
        mx_noise_float(vec3(p.x.mul(13).sub(drift.mul(7)), p.y.mul(13), time.mul(0.9))).mul(0.3),
      );
  const step = 0.03;
  const tumble = rush ? pull(rush.flow).yx.mul(rush.haste.mul(0.5)) : vec2(0);
  const here = lift(xz);
  const slope = vec2(lift(xz.add(vec2(step, 0))).sub(here), lift(xz.add(vec2(0, step))).sub(here))
    .mul(0.55)
    .add(influence.ripple(xz).mul(0.7))
    .add(influence.patter(xz).mul(0.4))
    .add(tumble);
  const facing = normalize(normalLocal.sub(vec3(slope.x, 0, slope.y)));
  const view = normalize(cameraPosition.sub(positionWorld));
  const bent = influence.fieldUv(xz.sub(view.xz.mul(0.05)).add(slope.mul(0.09)));
  const depth = depthOf(bent);
  const below = xz.sub(view.xz.mul(0.16)).add(slope.mul(0.12));
  const pebbles = detail(maps.clay_albedo, below.div(1.15)).rgb;
  const silt = detail(maps.rock_albedo, below.div(0.8).add(0.3)).r;
  const bed = pebbles.mul(silt.mul(1.3).add(0.35)).mul(vec3(0.95, 1, 0.8));
  const shimmer = (size: number, pace: number) =>
    mx_noise_float(vec3(below.mul(size).add(slope.mul(0.5)), time.mul(pace)))
      .abs()
      .oneMinus()
      .pow(9);
  const caustics = shimmer(3.4, 0.45).add(shimmer(5.1, 0.6).mul(0.6));
  const clear = depth
    .negate()
    .mul(vec3(9, 4.2, 5.5))
    .exp();
  const shore = smoothstep(0, 0.07, depth).mul(0.75).add(0.25);
  const lit = bed.mul(clear).mul(shore).mul(caustics.mul(1.6).add(0.75));
  const swirl = xz.add(slope.mul(0.12));
  const threads = mx_noise_float(vec3(swirl.mul(9), time.mul(0.4)))
    .add(mx_noise_float(vec3(swirl.mul(23), time.mul(0.7))).mul(0.6))
    .add(0.55);
  const dye = dyeAt(xz.add(slope.mul(0.05)));
  const thick = dye.mul(threads.clamp(0.12, 1.3)).add(dye.mul(dye).mul(0.12)).min(1.6);
  const seen = thick
    .mul(depth.mul(5).add(0.5))
    .mul(vec3(1.25, 5.5, 6))
    .negate()
    .exp();
  const cloud = vec3(0.036, 0.0024, 0.0018).mul(thick.mul(-1.3).exp().oneMinus());
  const tint = lit
    .add(vec3(0.004, 0.017, 0.014))
    .mul(seen)
    .add(cloud);

  const foam = rush
    ? smoothstep(0.25, 0.95, rush.flow(vec2(0)).add(rush.haste.mul(0.35))).mul(rush.haste)
    : float(0);

  const material = new THREE.MeshPhysicalNodeMaterial();
  material.colorNode = mix(tint, vec3(0.5, 0.6, 0.6).mul(seen).add(cloud), foam.mul(0.55));
  material.normalNode = transformNormalToView(facing);
  material.roughnessNode = float(0.06);
  material.metalnessNode = float(0);
  material.ior = 1.5;
  material.specularIntensity = 1;
  material.clearcoat = 0;
  const glow = influence.glowSoft(xz).pow(1.5);
  material.emissiveNode = vec3(0.3, 0.75, 0.3).mul(glow).mul(0.05);
  return material;
}

function createDrips(assets: JungleAssets, influence: Influence): THREE.Sprite {
  const chance = (salt: number) => hash(instanceIndex.add(salt * 977));
  const spots = uniformArray<"vec3">(assets.dripSpots.map((spot) => new THREE.Vector3(...spot)));
  const period = chance(71).mul(3).add(2);
  const age = influence.time.div(period).add(chance(72)).fract().mul(period);
  const fallen = age.sub(0.9).max(0);
  const from = spots.element(instanceIndex.mod(assets.dripSpots.length));
  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = from.sub(vec3(0, fallen.mul(fallen).mul(4.9), 0));
  material.scaleNode = vec2(0.016, fallen.mul(0.09).min(0.12).add(0.02)).mul(
    smoothstep(0, 0.8, age),
  );
  material.colorNode = vec3(0.5, 0.62, 0.66);
  material.opacityNode = smoothstep(1, 0.2, length(uv().sub(0.5)).mul(2))
    .mul(smoothstep(1.5, 0.7, fallen))
    .mul(0.75);
  material.mrtNode = leavesNoMotion;
  const drops = new THREE.Sprite(material);
  drops.count = assets.dripSpots.length * 2;
  drops.frustumCulled = false;
  return drops;
}

export function createWaterfall(
  assets: JungleAssets,
  influence: Influence,
  current: Current,
): THREE.Group {
  const { time } = influence;
  const state = attribute<"vec4">("color", "vec4");
  const across = uv().x;
  const clock = uv().y.oneMinus();
  const flow = flowing(time, across, clock, state.y);
  const here = flow(vec2(0));
  const slope = pull(flow);
  const hit = state.x;
  const loose = state.y;
  const channel = state.z;
  const churn = smoothstep(-0.25, 0.75, here.add(hit.mul(0.7)).add(loose.mul(0.35)));
  const strands = smoothstep(0.02, 0.5, here.mul(0.7).add(0.7).sub(loose.mul(0.95)));
  const cover = strands.max(loose.oneMinus().mul(0.5).add(0.12));
  const spent = smoothstep(-4.2, -8.4, positionLocal.y);
  const crumbs = mx_noise_float(vec3(across.mul(15), clock.sub(time).mul(9), 2.2))
    .mul(0.5)
    .add(0.5);
  const whole = smoothstep(spent.sub(0.12), spent.add(0.22), crumbs.mul(0.9).add(0.06)).mul(
    spent.oneMinus(),
  );
  const wobble = here.mul(0.1);
  const shoulder = mix(float(0.16), float(0.42), channel.mul(4).min(1));
  const sides = smoothstep(0, shoulder, across.add(wobble)).mul(
    smoothstep(0, shoulder, across.add(wobble).oneMinus()),
  );
  const white = churn.mul(churn).mul(channel.oneMinus());

  const material = new THREE.MeshPhysicalNodeMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const dye = current.fallen(clock).mul(3.2);
  const seen = dye
    .mul(vec3(0.5, 3.4, 3.6))
    .negate()
    .exp();
  const stained = vec3(0.09, 0.004, 0.004).mul(dye.mul(-2).exp().oneMinus());
  material.colorNode = mix(vec3(0.012, 0.03, 0.028), vec3(0.62, 0.72, 0.74), white)
    .mul(seen)
    .add(stained);
  material.emissiveNode = vec3(0.1, 0.13, 0.14).mul(white).mul(seen);
  const sideways = tangentView;
  const downward = bitangentView as unknown as THREE.Node<"vec3">;
  material.normalNode = normalize(normalView.add(sideways.mul(slope.x)).add(downward.mul(slope.y)));
  material.opacityNode = mix(float(0.5), mix(float(0.42), float(0.93), white), channel.oneMinus())
    .mul(mix(cover, float(1), channel))
    .mul(sides)
    .mul(state.w)
    .mul(whole);
  material.roughnessNode = mix(float(0.07), float(0.5), white);
  material.metalnessNode = float(0);
  material.ior = 1.5;
  material.mrtNode = leavesNoMotion;
  const sheet = new THREE.Mesh(shapeOf(assets, "cascade"), material);
  sheet.receiveShadow = true;
  const group = new THREE.Group();
  group.add(
    createBrook(assets, influence, current),
    sheet,
    createSplashes(assets, influence),
    createDrips(assets, influence),
  );
  return group;
}

function createSplashes(assets: JungleAssets, influence: Influence): THREE.Sprite {
  const chance = (salt: number) => hash(instanceIndex.add(salt * 977));
  const spots = uniformArray<"vec3">(assets.splashSpots.map((spot) => new THREE.Vector3(...spot)));
  const count = assets.splashSpots.length;
  const span = 0.85;
  const beat = influence.time.div(span).add(chance(62));
  const age = beat.fract().mul(span);
  const round = beat.floor().mul(7.31);
  const lucky = (salt: number) =>
    chance(salt)
      .add(round.mul(chance(salt + 9)).fract())
      .fract();
  const from = spots.element(instanceIndex.mod(count));
  const spot = from.add(
    vec3(
      lucky(63).mul(1.1).add(0.15).mul(age),
      lucky(64).mul(1.5).add(0.3).mul(age).sub(age.mul(age).mul(4.6)),
      lucky(65).sub(0.5).mul(1.9).mul(age),
    ),
  );
  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = spot;
  material.scaleNode = vec2(chance(66).mul(0.014).add(0.008), age.mul(0.045).add(0.014));
  const reach = length(uv().sub(0.5)).mul(2);
  material.colorNode = vec3(0.42, 0.52, 0.55);
  material.opacityNode = smoothstep(1, 0.2, reach)
    .mul(smoothstep(0, 0.05, age))
    .mul(smoothstep(span, span * 0.6, age))
    .mul(0.6);
  material.mrtNode = leavesNoMotion;
  const drops = new THREE.Sprite(material);
  drops.count = 900;
  drops.frustumCulled = false;
  return drops;
}
