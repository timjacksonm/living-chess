import * as THREE from "three/webgpu";
import {
  attribute,
  cameraPosition,
  dot,
  float,
  fwidth,
  interleavedGradientNoise,
  length,
  max,
  mix,
  mx_noise_float,
  normalView,
  positionView,
  positionViewDirection,
  positionWorld,
  screenCoordinate,
  sin,
  smoothstep,
  uv,
  vec3,
} from "three/tsl";
import { clamp, ease } from "../../animals/blend.ts";
import { type BirdFrame, type JungleAssets, type PerchSpot, shapeOf } from "./assets.ts";
import { type Bird, type BirdName, type Build, type Perch, createFlock } from "./flock.ts";
import type { Influence } from "./influence.ts";
import type { Life } from "./life.ts";
import type { Pose } from "./perching.ts";
import { DEAF, type Ears } from "../../sound/noises.ts";
import { createChorus } from "./chorus.ts";

const NAMES: readonly BirdName[] = ["parrot", "parrot", "turaco", "turaco", "hornbill"];
const JOINTS = 128;
const [BODY, NECK, HEAD, JAW, LEGS, FEET, CREST, TAIL, ARM] = [0, 1, 2, 3, 4, 5, 6, 7, 17];
const QUILLS = 10;
const SIDE = 3 + 2 * QUILLS;
const COUNT = ARM + 2 * SIDE;
const SLACK = 0.02;
const GLOOM = 0.7;
const CLEARED = 0.45;
const FIRST_DROPS = 0.1;
const LAST_DROPS = 0.03;
const REHEARSALS = 4;

export interface Plumed {
  mesh: THREE.SkinnedMesh;
  wear: (pose: Pose) => void;
}

export interface BirdModel {
  shape: THREE.BufferGeometry;
  frame: BirdFrame;
}

export function modelOf(assets: JungleAssets, name: BirdName): BirdModel {
  const frame = assets.birds[name];
  if (!frame) throw new Error(`birds.json has no ${name}`);
  const shape = shapeOf(assets, name);
  const chain = shape.getAttribute("uv1");
  const joints = new Uint16Array(chain.count * 4);
  const weights = new Float32Array(chain.count * 4);
  for (let i = 0; i < chain.count; i++) {
    const place = chain.getX(i) * JOINTS;
    const low = Math.floor(place + SLACK);
    const share = place - low < SLACK ? 0 : place - low;
    joints[i * 4] = low;
    joints[i * 4 + 1] = Math.min(COUNT - 1, low + 1);
    weights[i * 4] = 1 - share;
    weights[i * 4 + 1] = share;
  }
  shape.deleteAttribute("uv1");
  shape.setAttribute("skinIndex", new THREE.BufferAttribute(joints, 4));
  shape.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
  return { shape, frame };
}

export const perchesOf = (spots: readonly PerchSpot[]): Perch[] =>
  spots.map(([x, y, z, awayX, awayZ, level]) => ({
    at: new THREE.Vector3(x, y, z),
    away: new THREE.Vector3(awayX, 0, awayZ).normalize(),
    level: level === 1,
  }));

export const buildOf = ({ hip, sole }: BirdFrame): Build => ({ hip: hip[1], back: hip[2], sole });

export function createPlumage({ sun, sky }: Influence): THREE.MeshPhysicalNodeMaterial {
  const paint = attribute<"vec4">("color", "vec4");
  const kind = paint.w;
  const feather = smoothstep(0.78, 0.9, kind);
  const horny = smoothstep(0.55, 0.45, kind);
  const eye = smoothstep(0.2, 0.1, kind);
  const across = uv().x.sub(0.5).mul(2);
  const along = uv().y;
  const barbs = along.mul(46).sub(across.abs().mul(9));
  const fine = smoothstep(0.9, 0.25, fwidth(barbs));
  const comb = sin(barbs.mul(Math.PI * 2))
    .mul(0.5)
    .add(0.5);
  const shaft = smoothstep(0.09, 0.02, across.abs()).mul(smoothstep(1, 0.7, along));
  const ragged = mx_noise_float(vec3(uv().mul(7), kind.mul(3))).mul(0.12);
  const facing = positionViewDirection.dot(normalView).abs();
  const material = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide });
  const depth = mix(float(1), comb.mul(0.34).add(0.8), feather.mul(fine));
  const worn = mix(float(1), float(1).add(ragged), feather);
  material.colorNode = paint.rgb.mul(depth).mul(worn).mul(shaft.mul(feather).mul(-0.35).add(1));
  material.roughnessNode = mix(mix(float(0.74), float(0.5), horny), float(0.06), eye);
  material.specularIntensityNode = mix(float(0.45), float(1), horny);
  const looking = positionWorld.sub(cameraPosition).normalize();
  const behind = max(dot(looking, vec3(sun.x, sun.y, sun.z)), 0);
  const edge = facing.oneMinus().pow(3);
  material.emissiveNode = paint.rgb
    .mul(feather)
    .mul(edge.mul(0.12).add(behind.mul(0.1)))
    .mul(sky.sunshine);
  const near = smoothstep(0.6, 1.5, positionView.z.negate());
  const far = smoothstep(46, 37, length(positionWorld.xz));
  material.maskNode = near.mul(far).greaterThan(interleavedGradientNoise(screenCoordinate.xy));
  return material;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const ONE = new THREE.Vector3(1, 1, 1);

export function createPlumed({ shape, frame }: BirdModel, material: THREE.Material): Plumed {
  const bones = Array.from({ length: COUNT }, () => {
    const bone = new THREE.Bone();
    bone.matrixAutoUpdate = false;
    return bone;
  });
  const point = (from: readonly number[]) => new THREE.Vector3(...from);
  const heads = Array.from({ length: COUNT }, () => new THREE.Vector3());
  const [neck, head, jaw, hip, ankle, crest, tail] = [
    frame.neck,
    frame.head,
    frame.jaw,
    frame.hip,
    frame.ankle,
    frame.crest,
    frame.tail,
  ].map(point) as [
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
  ];
  heads[NECK]!.copy(neck);
  heads[HEAD]!.copy(head);
  heads[JAW]!.copy(jaw);
  heads[LEGS]!.copy(hip);
  heads[FEET]!.copy(ankle);
  heads[CREST]!.copy(crest);
  for (let i = 0; i < QUILLS; i++) heads[TAIL + i]!.copy(tail);
  const wing = frame.wing.map(({ at, fold, turn }) => ({
    at: point(at),
    fold: point(fold),
    turn: new THREE.Quaternion(...turn),
  }));
  wing.forEach(({ at }, i) => {
    heads[ARM + i]!.copy(at);
    heads[ARM + SIDE + i]!.set(-at.x, at.y, at.z);
  });
  const skeleton = new THREE.Skeleton(
    bones,
    heads.map(({ x, y, z }) => new THREE.Matrix4().makeTranslation(-x, -y, -z)),
  );
  const mesh = new THREE.SkinnedMesh(shape, material);
  for (const bone of bones) mesh.add(bone);
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.rotation.order = "YXZ";

  const spot = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const swell = new THREE.Vector3();
  const spin = new THREE.Quaternion();
  const more = new THREE.Quaternion();
  const gaze = new THREE.Quaternion();
  const upright = new THREE.Quaternion();
  const inverse = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const still = new THREE.Quaternion();
  const put = (index: number, at: THREE.Vector3, turn: THREE.Quaternion, size = ONE) => {
    bones[index]!.matrix.compose(at, turn, size);
  };

  const wearWing = (pose: Pose, side: 0 | 1) => {
    const open = clamp(pose.open[side]);
    const shut = ease(1 - open);
    const lift = pose.lift * open;
    const bend = pose.bend * open;
    const twist = pose.twist * open;
    const wrist = wing[2]!;
    for (let i = 0; i < wing.length; i++) {
      const { at, fold, turn } = wing[i]!;
      spot.lerpVectors(at, fold, shut);
      spin.copy(still).slerp(turn, shut);
      const primary = i >= 3 && i < 3 + QUILLS;
      if (i === 2 || primary) {
        const out = primary ? (i - 3) / (QUILLS - 1) : 0.4;
        pivot.lerpVectors(wrist.at, wrist.fold, shut);
        more.setFromAxisAngle(Z, bend);
        spot.sub(pivot).applyQuaternion(more).add(pivot);
        spin.premultiply(more);
        more.setFromAxisAngle(Z, bend * 0.45 * out);
        spin.premultiply(more);
      }
      pivot.lerpVectors(wing[0]!.at, wing[0]!.fold, shut);
      more.setFromAxisAngle(X, twist);
      spot.sub(pivot).applyQuaternion(more);
      spin.premultiply(more);
      more.setFromAxisAngle(Z, lift);
      spot.applyQuaternion(more).add(pivot);
      spin.premultiply(more);
      if (side === 1) {
        spot.x = -spot.x;
        spin.set(spin.x, -spin.y, -spin.z, spin.w);
      }
      put(ARM + side * SIDE + i, spot, spin);
    }
  };

  return {
    mesh,
    wear: (pose) => {
      mesh.visible = pose.visible;
      if (!pose.visible) return;
      mesh.position.copy(pose.at);
      mesh.rotation.set(pose.pitch, pose.heading, pose.roll);
      inverse.copy(mesh.quaternion).invert();
      const plump = 1 + 0.1 * pose.fluff;
      put(BODY, spot.set(0, 0, 0), still, swell.set(plump, plump, 1));

      euler.set(pose.dip, pose.heading + pose.yaw, pose.tilt);
      gaze.setFromEuler(euler).premultiply(inverse);
      spin.copy(still).slerp(gaze, 0.34);
      more.setFromAxisAngle(X, pose.neck);
      spin.premultiply(more);
      put(NECK, neck, spin, swell.set(1 + 0.08 * pose.fluff, 1 + 0.08 * pose.fluff, 1));
      pivot.copy(head).sub(neck).applyQuaternion(spin).add(neck);
      put(HEAD, pivot, gaze);
      spot.copy(jaw).sub(head).applyQuaternion(gaze).add(pivot);
      more.setFromAxisAngle(X, -0.34 * pose.gape);
      put(JAW, spot, spin.copy(gaze).multiply(more));
      spot.copy(crest).sub(head).applyQuaternion(gaze).add(pivot);
      more.setFromAxisAngle(X, 0.62 - 0.72 * pose.crest);
      put(CREST, spot, spin.copy(gaze).multiply(more));

      euler.set(0, pose.heading, 0);
      upright.setFromEuler(euler).premultiply(inverse);
      const trailing = more.setFromAxisAngle(X, -1.32 * pose.legs);
      spin.copy(trailing).slerp(upright, pose.grip);
      spot.copy(pose.foothold).sub(pose.at);
      spot.y += hip.y - frame.sole;
      spot.applyQuaternion(inverse);
      pivot.set(hip.x, hip.y + 0.03 * pose.legs, hip.z).lerp(spot, pose.grip);
      put(LEGS, pivot, spin);
      spot.copy(ankle).sub(hip).applyQuaternion(spin).add(pivot);
      more.setFromAxisAngle(X, -0.9 * pose.legs * (1 - pose.grip));
      put(FEET, spot, spin.multiply(more));

      const middle = (QUILLS - 1) / 2;
      for (let i = 0; i < QUILLS; i++) {
        const aside = (i - middle) / middle;
        spin.setFromAxisAngle(X, -pose.cock);
        more.setFromAxisAngle(Y, aside * clamp(pose.fan, 0, 1.2) * 0.58);
        put(TAIL + i, tail, spin.multiply(more));
      }
      wearWing(pose, 0);
      wearWing(pose, 1);
    },
  };
}

export interface Birds extends Life {
  heardBy: (ears: Ears) => void;
  startle: (x: number, z: number, weight: number) => void;
}

export function createBirds(assets: JungleAssets, influence: Influence): Birds {
  const group = new THREE.Group();
  const material = createPlumage(influence);
  const models = new Map<BirdName, BirdModel>();
  for (const name of NAMES) if (!models.has(name)) models.set(name, modelOf(assets, name));
  const perches = perchesOf(assets.perchSpots);
  const builds = Object.fromEntries(
    [...models].map(([name, { frame }]) => [name, buildOf(frame)]),
  ) as Record<BirdName, Build>;
  const flock = createFlock(perches, builds, NAMES);
  const dressed: { bird: Bird; plumed: Plumed }[] = flock.birds.map((bird) => {
    const plumed = createPlumed(models.get(bird.name)!, material);
    group.add(plumed.mesh);
    return { bird, plumed };
  });
  const chorus = createChorus(flock.birds);
  let ears = DEAF;
  let stormy = false;
  let rehearsing = REHEARSALS;
  return {
    group,
    heardBy: (listener) => {
      ears = listener;
    },
    startle: flock.startle,
    update: (dt) => {
      const { cloud, rain } = influence.sky;
      const [dark, drops] = stormy ? [CLEARED, LAST_DROPS] : [GLOOM, FIRST_DROPS];
      stormy = cloud.value > dark || rain.value > drops;
      flock.update(dt, stormy);
      chorus(dt, stormy, ears);
      for (const { bird, plumed } of dressed) {
        plumed.wear(bird);
        plumed.mesh.visible ||= rehearsing > 0;
      }
      rehearsing -= 1;
    },
  };
}
