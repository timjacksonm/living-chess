import * as THREE from "three/webgpu";
import {
  attribute,
  cameraPosition,
  cos,
  dot,
  float,
  hash,
  instanceIndex,
  interleavedGradientNoise,
  length,
  mix,
  mx_noise_float,
  positionLocal,
  positionView,
  positionViewDirection,
  normalView,
  screenCoordinate,
  sin,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import { leavesNoMotion } from "../../render/motion.ts";
import type { Sunlight } from "../../render/shafts.ts";
import { type JungleAssets, shapeOf } from "./assets.ts";
import type { Influence } from "./influence.ts";

export interface Life {
  group: THREE.Group;
  update: (dt: number, time: number) => void;
}

const UP = new THREE.Vector3(0, 1, 0);

export function createLife(assets: JungleAssets, influence: Influence, sunlight: Sunlight): Life {
  const group = new THREE.Group();
  const parts = [
    createButterflies(assets, influence),
    createAnts(assets, influence),
    createFrog(assets, influence),
    createFallingLeaves(assets),
  ];
  for (const part of parts) group.add(part.group);
  group.add(createFireflies(influence), createDust(influence, sunlight), createMist(influence));
  return {
    group,
    update: (dt, time) => {
      for (const part of parts) part.update(dt, time);
    },
  };
}

function split(source: THREE.BufferGeometry, keep: (x: number, y: number) => boolean) {
  const weight = source.getAttribute("uv");
  const index = source.getIndex();
  if (!index) throw new Error("creature shapes are indexed");
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corner = index.getX(i);
    const last = index.getX(i + 2);
    const x = (weight.getX(corner) + weight.getX(index.getX(i + 1)) + weight.getX(last)) / 3;
    if (keep(x, weight.getY(corner))) kept.push(corner, index.getX(i + 1), last);
  }
  const part = source.clone();
  part.setIndex(kept);
  return part;
}

const LEAN = 0.6;
const GLOOM = 0.7;
const SHELTERING = 9;
const SHELTER = 30;

const HAUNTS = [
  { x: -10.6, z: 5.2, along: 0.9, out: 3.1 },
  { x: 10.6, z: 4.4, along: 0.9, out: 3.4 },
  { x: -4.4, z: 10.6, along: 3.2, out: 0.9 },
  { x: 5.2, z: 10.6, along: 3.0, out: 0.9 },
];
const CROSSING = 0.8;

function drift(t: number, wanders: { x: number; z: number; along: number; out: number } | null) {
  if (wanders)
    return {
      x: wanders.x + (Math.sin(t) + 0.25 * Math.sin(t * 2.7 + 1)) * wanders.along * 0.8,
      z: wanders.z + (Math.cos(t * 1.13) + 0.25 * Math.sin(t * 3.1)) * wanders.out * 0.8,
    };
  const across = THREE.MathUtils.smoothstep(Math.sin(t * 0.41), CROSSING, 1);
  const out = 12.4 - 9.5 * across + 0.5 * Math.sin(t * 2.7);
  return { x: Math.sin(t) * out, z: Math.cos(t) * out };
}

function createButterflies(assets: JungleAssets, { sky }: Influence): Life {
  const count = HAUNTS.length + 1;
  const group = new THREE.Group();
  const paint = attribute<"vec4">("color", "vec4").rgb;
  const facing = positionViewDirection.dot(normalView).abs();
  const shimmer = mix(vec3(0.35, 0.3, 1.1), vec3(0.6, 1.25, 1.35), facing);
  const scales = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.5 });
  scales.colorNode = paint.mul(shimmer).mul(0.8);
  scales.emissiveNode = paint.mul(shimmer).mul(0.03);
  scales.metalness = 0.15;
  const velvet = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  velvet.colorNode = paint;
  const clear = smoothstep(1.4, 3.4, positionView.z.negate());
  scales.maskNode = velvet.maskNode = clear.greaterThan(
    interleavedGradientNoise(screenCoordinate.xy),
  );
  const source = shapeOf(assets, "butterfly");
  const make = (shape: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(shape, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  const trunk = make(
    split(source, (_x, y) => y < 0.5),
    velvet,
  );
  const right = make(
    split(source, (x, y) => y >= 0.5 && x > 0.5),
    scales,
  );
  const left = make(
    split(source, (x, y) => y >= 0.5 && x <= 0.5),
    scales,
  );

  const flyers = Array.from({ length: count }, (_, i) => ({
    phase: i * 2.399,
    haunt: HAUNTS[i] ?? null,
    speed: HAUNTS[i] ? 0.34 + 0.08 * Math.sin(i * 5.1) : 0.13,
    size: 2.1 + 0.5 * Math.sin(i * 3.3),
    beat: i,
    bank: 0,
    course: 0,
    past: new THREE.Vector3(),
    turn: new THREE.Quaternion(),
  }));
  const spot = new THREE.Vector3();
  const travel = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const flap = new THREE.Matrix4();
  const goal = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const ahead = new THREE.Euler(0, 0, 0, "YXZ");
  let hidden = 0;
  return {
    group,
    update: (dt, time) => {
      const flees = sky.cloud.value > GLOOM;
      hidden = THREE.MathUtils.clamp(hidden + (flees ? dt : -dt) / SHELTERING, 0, 1);
      group.visible = hidden < 1;
      const away = hidden * hidden * SHELTER;
      flyers.forEach((flyer, i) => {
        const t = time * flyer.speed + flyer.phase;
        const gliding = Math.sin(time * 0.6 + flyer.phase * 3) > 0.6;
        const { x, z } = drift(t, flyer.haunt);
        spot.set(
          x,
          (flyer.haunt ? 1.6 : 2.7) +
            Math.sin(t * 1.9) * 0.45 +
            Math.sin(time * 3.1 + flyer.phase) * 0.1 -
            Math.sin(flyer.beat) * (gliding ? 0.01 : 0.045),
          z,
        );
        spot.x += Math.cos(flyer.phase) * away;
        spot.y += away * 0.3;
        spot.z += Math.sin(flyer.phase) * away;
        travel.copy(spot).sub(flyer.past);
        flyer.past.copy(spot);
        if (travel.lengthSq() > 1e-9) {
          const course = Math.atan2(-travel.x, -travel.z);
          const veer = Math.atan2(Math.sin(course - flyer.course), Math.cos(course - flyer.course));
          const tilt = THREE.MathUtils.clamp((veer / Math.max(dt, 1e-3)) * LEAN, -0.9, 0.9);
          flyer.course = course;
          flyer.bank += (tilt - flyer.bank) * (1 - Math.exp(-dt * 3));
          ahead.set(gliding ? 0.15 : 0.5, course, flyer.bank + Math.sin(t * 7.3) * 0.25);
          goal.setFromEuler(ahead);
        }
        flyer.turn.slerp(goal, 1 - Math.exp(-dt * 5));
        flyer.beat += dt * (gliding ? 4 : 17);
        const lift = gliding
          ? 0.5 + Math.sin(flyer.beat) * 0.12
          : 0.45 + Math.sin(flyer.beat + 0.5 * Math.sin(flyer.beat)) * 1.05;
        matrix.compose(spot, flyer.turn, scale.setScalar(flyer.size));
        trunk.setMatrixAt(i, matrix);
        right.setMatrixAt(i, flap.makeRotationZ(lift).premultiply(matrix));
        left.setMatrixAt(i, flap.makeRotationZ(-lift).premultiply(matrix));
      });
      for (const mesh of [trunk, right, left]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function createAnts(assets: JungleAssets, influence: Influence): Life {
  const group = new THREE.Group();
  const count = 64;
  const trail = new THREE.CatmullRomCurve3(assets.antTrail.map((p) => new THREE.Vector3(...p)));
  const steps = trail.getSpacedPoints(700);
  const span = trail.getLength();
  const paint = attribute<"vec4">("color", "vec4").rgb;
  const part = uv();
  const skin = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.32, clearcoat: 0.6 });
  skin.colorNode = paint;
  const phase = part.x
    .mul(Math.PI * 4)
    .add(influence.time.mul(17))
    .add(hash(instanceIndex).mul(6.28));
  const leaf = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, side: THREE.DoubleSide });
  leaf.colorNode = paint;
  leaf.emissiveNode = paint.mul(0.12);
  const shape = shapeOf(assets, "ant").clone();
  const position = shape.getAttribute("position");
  const weight = shape.getAttribute("uv");
  const stride = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const foot = Math.max(0, 1 - position.getY(i) / 0.03) * weight.getY(i);
    stride[i * 3 + 2] = foot * 0.012;
    stride[i * 3 + 1] = foot * 0.007;
  }
  shape.setAttribute("stride", new THREE.BufferAttribute(stride, 3));
  const reach = attribute<"vec3">("stride", "vec3");
  skin.positionNode = positionLocal.add(
    vec3(0, reach.y.mul(cos(phase).max(0)).mul(1.6), reach.z.mul(sin(phase)).mul(-1.6)),
  );
  const ants = new THREE.InstancedMesh(shape, skin, count);
  const loads = new THREE.InstancedMesh(shapeOf(assets, "cargo"), leaf, count);
  for (const mesh of [ants, loads]) {
    mesh.castShadow = mesh === loads;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
  }
  const at = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const side = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const travellers = Array.from({ length: count }, (_, i) => ({
    out: i % 2 === 0,
    start: ((i * 0.618) % 1) * span,
    speed: 0.17 + 0.03 * Math.sin(i * 7.7),
    lane: 0.028 + 0.016 * Math.sin(i * 4.1),
    size: 0.85 + 0.15 * Math.sin(i * 9.1),
  }));
  return {
    group,
    update: (_dt, time) => {
      travellers.forEach((ant, i) => {
        const gone = (ant.start + time * ant.speed) % span;
        const share = ant.out ? gone / span : 1 - gone / span;
        const slot = share * 698;
        const low = Math.floor(slot);
        const from = steps[low];
        const to = steps[low + 1];
        if (!from || !to) return;
        at.copy(from).lerp(to, slot - low);
        ahead.copy(to).sub(from).normalize();
        if (!ant.out) ahead.negate();
        side.crossVectors(ahead, UP).normalize();
        upward.crossVectors(side, ahead).normalize();
        at.addScaledVector(side, ant.lane + Math.sin(time * 2 + i) * 0.006);
        matrix.makeBasis(side, upward, ahead.negate());
        matrix.scale(upward.setScalar(ant.size));
        matrix.setPosition(at);
        ants.setMatrixAt(i, matrix);
        loads.setMatrixAt(i, ant.out ? zero : matrix);
      });
      ants.instanceMatrix.needsUpdate = true;
      loads.instanceMatrix.needsUpdate = true;
    },
  };
}

function createFrog(assets: JungleAssets, influence: Influence): Life {
  const group = new THREE.Group();
  const paint = attribute<"vec4">("color", "vec4").rgb;
  const { time } = influence;
  const skin = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 0.18 });
  skin.clearcoatRoughness = 0.3;
  const speckle = mx_noise_float(positionLocal.mul(190))
    .mul(0.5)
    .add(mx_noise_float(positionLocal.mul(60)).mul(0.5));
  skin.colorNode = mix(vec3(dot(paint, vec3(0.3, 0.55, 0.15))), paint, 0.72).mul(
    speckle.mul(0.5).add(0.68),
  );
  skin.roughnessNode = speckle.mul(0.2).add(0.42);
  const breath = sin(time.mul(7))
    .mul(0.5)
    .add(0.5)
    .mul(smoothstep(-0.4, 0.3, sin(time.mul(0.8))));
  skin.positionNode = positionLocal.add(
    vec3(positionLocal.x.mul(0.12), float(-0.006), 0).mul(uv().x).mul(breath),
  );
  const wet = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.05, clearcoat: 1 });
  wet.colorNode = paint;
  const body = new THREE.Mesh(shapeOf(assets, "frog"), skin);
  const eyes = new THREE.Mesh(shapeOf(assets, "frogeyes"), wet);
  body.castShadow = body.receiveShadow = true;
  eyes.castShadow = true;
  const frog = new THREE.Group();
  frog.add(body, eyes);
  frog.rotation.order = "YXZ";
  frog.scale.setScalar(1.7);
  group.add(frog);
  const spots = assets.frogSpots.map((p) => new THREE.Vector3(...p));
  let here = 0;
  let next = 0;
  let leap = -1;
  let wait = 9;
  frog.position.copy(spots[0] ?? frog.position);
  frog.rotation.y = -1.2;
  let heading = -1.2;
  return {
    group,
    update: (dt) => {
      const from = spots[here];
      const to = spots[next];
      if (!from || !to) return;
      if (leap >= 0) {
        leap = Math.min(1, leap + dt / 0.55);
        frog.position.lerpVectors(from, to, leap);
        frog.position.y += Math.sin(leap * Math.PI) * 0.65;
        frog.rotation.x = Math.cos(leap * Math.PI) * 0.5 * Math.sin(leap * Math.PI);
        frog.scale.set(1.7, 1.7, 1.7 * (1 + 0.25 * Math.sin(leap * Math.PI)));
        if (leap === 1) {
          here = next;
          leap = -1;
          wait = 8 + Math.random() * 10;
        }
        return;
      }
      wait -= dt;
      if (wait < 1.2) {
        if (next === here) next = (here + 1) % spots.length;
        const aim = spots[next];
        if (aim) heading = Math.atan2(-(aim.x - from.x), -(aim.z - from.z));
        const crouch = Math.max(0, 1 - Math.abs(wait - 0.2) / 0.3);
        frog.scale.set(1.7 + crouch * 0.12, 1.7 - crouch * 0.35, 1.7);
      }
      const off = Math.atan2(
        Math.sin(heading - frog.rotation.y),
        Math.cos(heading - frog.rotation.y),
      );
      frog.rotation.y += off * Math.min(1, dt * 6);
      if (wait <= 0) leap = 0;
    },
  };
}

function createFallingLeaves(assets: JungleAssets): Life {
  const group = new THREE.Group();
  const count = 16;
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
  const base = texture(assets.maps.leaf_albedo, uv()).rgb;
  material.colorNode = base.mul(
    mix(vec3(1.1, 0.75, 0.45), vec3(0.9, 1.05, 0.5), hash(instanceIndex)),
  );
  const mesh = new THREE.InstancedMesh(shapeOf(assets, "deadleaf_0"), material, count);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);
  const dummy = new THREE.Object3D();
  const fall = (i: number, cycle: number) => {
    const a = Math.sin(i * 127.1 + cycle * 311.7) * 43758.5;
    const b = Math.sin(i * 269.5 + cycle * 183.3) * 43758.5;
    return [(a - Math.floor(a)) * 17.6 - 8.8, (b - Math.floor(b)) * 17.6 - 8.8] as const;
  };
  return {
    group,
    update: (_dt, time) => {
      for (let i = 0; i < count; i++) {
        const period = 21 + (i % 5) * 3;
        const age = time / period + i / count;
        const cycle = Math.floor(age);
        const t = (age - cycle) * period;
        const [x, z] = fall(i, cycle);
        const air = 11;
        const down = Math.min(1, t / air);
        const floor = assets.heightAt(x, z);
        const swing = (1 - down) * Math.sin(t * 1.9 + i);
        dummy.position.set(
          x + swing * 0.8,
          Math.max(floor, -0.06) + 0.035 + (1 - down) * 9,
          z + Math.cos(t * 1.3 + i) * (1 - down) * 0.6,
        );
        dummy.rotation.set(
          swing * 0.9,
          t * 0.7 * (down < 1 ? 1 : 0) + i + (down < 1 ? 0 : air * 0.7),
          swing * 0.7,
        );
        dummy.scale.setScalar(1.15 * Math.min(1, t) * Math.min(1, Math.max(0, period - t) / 2));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function motes(count: number, material: THREE.SpriteNodeMaterial): THREE.Sprite {
  material.transparent = true;
  material.depthWrite = false;
  material.mrtNode = leavesNoMotion;
  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;
  return sprite;
}

const chance = (salt: number) => hash(instanceIndex.add(salt * 977));

function createFireflies(influence: Influence): THREE.Sprite {
  const { time, sky } = influence;
  const own = chance(1);
  const pace = time.mul(own.mul(0.1).add(0.07));
  const home = vec3(
    chance(2).sub(0.5).mul(25),
    chance(3).mul(1.5).add(0.45),
    chance(4).sub(0.62).mul(23),
  );
  const wander = vec3(
    mx_noise_float(vec3(pace, own.mul(91), 1.5)),
    mx_noise_float(vec3(pace, own.mul(57), 7.5)).mul(0.45),
    mx_noise_float(vec3(pace, own.mul(33), 3.5)),
  );
  const material = new THREE.SpriteNodeMaterial({ blending: THREE.AdditiveBlending });
  const spot = home.add(wander.mul(3.2));
  material.positionNode = spot;
  const faint = smoothstep(4, 11, spot.distance(cameraPosition)).toVertexStage();
  const blink = smoothstep(0.35, 0.95, sin(time.mul(own.mul(0.9).add(0.8)).add(own.mul(40))));
  const reach = length(uv().sub(0.5)).mul(2);
  const core = smoothstep(0.22, 0, reach)
    .mul(5)
    .add(smoothstep(1, 0, reach).pow(3).mul(0.55));
  material.colorNode = vec3(0.85, 1, 0.3).mul(core).mul(blink).mul(faint).mul(sky.rain.oneMinus());
  material.scaleNode = vec2(0.15);
  return motes(70, material);
}

function createDust(influence: Influence, sunlight: Sunlight): THREE.Sprite {
  const { time, sun, sky } = influence;
  const own = chance(11);
  const rise = chance(12)
    .add(time.mul(0.006).mul(own.add(0.5)))
    .fract();
  const drift = vec3(
    chance(13)
      .sub(0.5)
      .mul(14)
      .add(sin(time.mul(0.11).add(own.mul(50))).mul(0.7)),
    rise.mul(3.2).add(0.1),
    chance(14)
      .sub(0.5)
      .mul(14)
      .add(cos(time.mul(0.09).add(own.mul(80))).mul(0.7)),
  );
  const lean = vec3(sun.x / sun.y, 0, sun.z / sun.y);
  const material = new THREE.SpriteNodeMaterial({ blending: THREE.AdditiveBlending });
  const spot = drift.add(lean.mul(drift.y));
  const lit = sunlight(spot).toVertexStage();
  material.positionNode = spot;
  const reach = length(uv().sub(0.5)).mul(2);
  const twinkle = sin(time.mul(own.mul(1.4).add(0.4)).add(own.mul(90)))
    .mul(0.5)
    .add(0.5);
  const ends = smoothstep(0, 0.15, rise).mul(smoothstep(1, 0.6, rise));
  material.colorNode = vec3(1, 0.86, 0.58)
    .mul(smoothstep(1, 0, reach))
    .mul(twinkle)
    .mul(ends)
    .mul(lit.mul(lit))
    .mul(sky.sunshine)
    .mul(sky.rain.oneMinus())
    .mul(0.7);
  material.scaleNode = vec2(own.mul(0.022).add(0.016));
  return motes(300, material);
}

function createMist(influence: Influence): THREE.Group {
  const { time, sky } = influence;
  const group = new THREE.Group();
  const cloud = (
    count: number,
    salt: number,
    place: (life: THREE.Node<"float">) => THREE.Node<"vec3">,
    size: number,
    strength: THREE.Node<"float">,
  ) => {
    const life = chance(salt).add(time.mul(0.05)).fract();
    const material = new THREE.SpriteNodeMaterial();
    const spot = place(life);
    material.positionNode = spot;
    const reach = length(uv().sub(0.5)).mul(2);
    const wisps = mx_noise_float(
      vec3(
        uv()
          .mul(2.6)
          .add(chance(salt + 4).mul(40)),
        time.mul(0.12),
      ),
    )
      .mul(0.6)
      .add(0.5)
      .max(0);
    material.colorNode = vec3(0.34, 0.43, 0.45);
    material.opacityNode = reach
      .mul(reach)
      .mul(-3.6)
      .exp()
      .sub(0.027)
      .max(0)
      .mul(wisps)
      .mul(sin(life.mul(Math.PI)))
      .mul(strength);
    material.scaleNode = vec2(life.mul(0.9).add(0.55).mul(size));
    group.add(motes(count, material));
  };
  const scattered = (salt: number, width: number) => chance(salt).sub(0.5).mul(width);
  cloud(
    100,
    31,
    (life) => {
      const low = chance(32).sqrt();
      const wide = low.mul(2.4).add(0.3);
      return vec3(
        scattered(33, 1).mul(wide).add(12.9).add(life.mul(0.9)),
        low.mul(-5).sub(3.2).sub(life.mul(0.8)),
        scattered(34, 1).mul(wide).add(2),
      );
    },
    2.3,
    float(0.021),
  );
  cloud(
    34,
    47,
    (life) =>
      vec3(scattered(48, 20).add(life.mul(1.2)), life.mul(0.35).add(0.15), scattered(49, 18)),
    2.6,
    sky.mist.mul(0.06).add(0.022),
  );
  return group;
}
