import * as THREE from "three/webgpu";
import {
  attribute,
  cameraPosition,
  cross,
  hash,
  instanceIndex,
  length,
  positionGeometry,
  smoothstep,
  uv,
  varying,
  vec3,
} from "three/tsl";
import { leavesNoMotion } from "../../render/motion.ts";
import type { Influence } from "./influence.ts";
import { seeded } from "./seeded.ts";

const STREAKS = 7000;
const IMPACTS = 650;
const BEADS = 4;
const FIELD = { wide: 34, tall: 24, deep: -8 };
const SPEED = 17;
const ROOF = 11.6;
const LANDING = 8.9;
const LIFE = 0.3;
const GRAVITY = 9;
const PALE = [0.6, 0.68, 0.66] as const;

const still = new THREE.Matrix4();
const chance = (salt: number) => hash(instanceIndex.add(salt * 977));

function sprinkled(
  shape: THREE.BufferGeometry,
  count: number,
  { sky }: Influence,
  paint: (material: THREE.MeshBasicNodeMaterial) => void,
): THREE.InstancedMesh {
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  material.mrtNode = leavesNoMotion;
  material.colorNode = vec3(...PALE).mul(sky.flash.mul(1.5).add(1));
  paint(material);
  const mesh = new THREE.InstancedMesh(shape, material, count);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, still);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

function createStreaks(influence: Influence): THREE.InstancedMesh {
  const { time, sky } = influence;
  return sprinkled(new THREE.PlaneGeometry(1, 1), STREAKS, influence, (material) => {
    const pace = chance(3).mul(0.35).add(0.85);
    const fallen = time
      .mul(SPEED / FIELD.tall)
      .mul(pace)
      .add(chance(4))
      .fract();
    const lean = vec3(chance(5).mul(0.03).add(0.05), 1, 0.03).normalize();
    const spot = vec3(
      chance(1).sub(0.5).mul(FIELD.wide),
      fallen.oneMinus().mul(FIELD.tall).add(FIELD.deep),
      chance(2).sub(0.5).mul(FIELD.wide),
    );
    const middle = spot.add(vec3(lean.x, 0, lean.z).mul(spot.y));
    const toEye = cameraPosition.sub(middle);
    const far = toEye.length();
    const sheltered = spot.y.lessThan(-1).and(spot.x.abs().max(spot.z.abs()).lessThan(ROOF));
    const falls = chance(6).lessThan(sky.rain).and(sheltered.not()).select(1, 0);
    const wide = far.mul(0.00075).max(0.005).mul(falls);
    material.positionNode = middle
      .add(lean.mul(positionGeometry.y).mul(pace.mul(0.75)))
      .add(cross(lean, toEye).normalize().mul(positionGeometry.x).mul(wide));
    const clear = varying(smoothstep(2, 6, far).mul(smoothstep(75, 30, far)));
    material.opacityNode = uv().y.mul(uv().y.oneMinus()).mul(4).mul(clear).mul(0.26);
  });
}

function createBeads(influence: Influence, heightAt: (x: number, z: number) => number) {
  const { time, sky } = influence;
  const random = seeded(4021);
  const values = new Float32Array(IMPACTS * BEADS * 4);
  for (let i = 0; i < IMPACTS; i++) {
    const [x, z, phase] = [(random() * 2 - 1) * LANDING, (random() * 2 - 1) * LANDING, random()];
    for (let k = 0; k < BEADS; k++)
      values.set([x, heightAt(x, z) + 0.012, z, phase], (i * BEADS + k) * 4);
  }
  const shape = new THREE.PlaneGeometry(1, 1);
  shape.setAttribute("impact", new THREE.InstancedBufferAttribute(values, 4));
  const impact = attribute<"vec4">("impact", "vec4");
  const beat = impact.w.mul(0.7).add(0.7);
  const age = time.div(beat).add(impact.w.mul(37)).fract().mul(beat).div(LIFE);
  const falls = impact.w.mul(71).fract().lessThan(sky.rain);
  const live = age.lessThan(1).and(falls).select(1, 0);
  return sprinkled(shape, IMPACTS * BEADS, influence, (material) => {
    const turn = chance(21).mul(6.283);
    const after = age.mul(LIFE);
    const rise = after.mul(chance(22).mul(0.7).add(0.9)).sub(after.mul(after).mul(GRAVITY / 2));
    const out = after.mul(chance(23).mul(0.45).add(0.2));
    const middle = impact.xyz.add(vec3(turn.cos().mul(out), rise.max(0), turn.sin().mul(out)));
    const toEye = cameraPosition.sub(middle);
    const side = cross(vec3(0, 1, 0), toEye).normalize();
    const size = toEye.length().mul(0.0011).max(0.012).mul(live);
    material.positionNode = middle
      .add(side.mul(positionGeometry.x).mul(size))
      .add(cross(toEye.normalize(), side).mul(positionGeometry.y).mul(size));
    material.opacityNode = smoothstep(1, 0.5, length(uv().sub(0.5)).mul(2))
      .mul(varying(smoothstep(1, 0.7, age)))
      .mul(0.6);
  });
}

export function createRain(
  influence: Influence,
  heightAt: (x: number, z: number) => number,
): THREE.Group {
  const group = new THREE.Group();
  group.add(createStreaks(influence), createBeads(influence, heightAt));
  return group;
}
