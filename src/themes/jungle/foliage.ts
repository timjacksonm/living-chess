import * as THREE from "three/webgpu";
import {
  attribute,
  dot,
  float,
  frontFacing,
  instancedBufferAttribute,
  mix,
  normalMap,
  normalViewGeometry,
  positionLocal,
  positionViewDirection,
  smoothstep,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { squareCenter } from "../../board/squares.ts";
import { detail } from "../../render/detail.ts";
import { dial, dye } from "../../render/dial.ts";
import { swaying } from "../../render/motion.ts";
import { thinned } from "../../render/thin.ts";
import { type JungleAssets, type Placement, shapeOf } from "./assets.ts";
import type { Influence } from "./influence.ts";

const THIN = 0.3;
const COARSE = 0.06;
const FAR = 9;
const NEAREST = new THREE.Box3(new THREE.Vector3(-9, -1, -9), new THREE.Vector3(9, 1, 9));

export interface Look {
  tint: [number, number, number];
  dry?: number;
  shine?: number;
  through?: number;
  shadow?: boolean;
  sway?: number;
  blooming?: boolean;
  shines?: [number, number, number];
  tall?: number;
}

export interface Roaming {
  spot: THREE.UniformNode<"vec3", THREE.Vector3>;
  risen: THREE.UniformNode<"float", number>;
}

const LOOKS: Record<string, Look> = {
  fern: { tint: [0.95, 0.95, 0.85], through: 1.1 },
  fernlet: { tint: [1.05, 1, 0.85], through: 1.1 },
  broad: { tint: [1, 1, 0.95], shine: 0.12 },
  calathea: { tint: [1, 1, 1], shine: 0.08 },
  taro: { tint: [1, 1, 0.95], shine: 0.05, through: 1.1 },
  young: { tint: [0.9, 0.92, 0.8] },
  orchid: { tint: [1, 1, 1], through: 0.8, sway: 0.6 },
  marigold: { tint: [1, 1, 1], through: 0.6, sway: 0.7 },
  grass: { tint: [0.95, 0.95, 0.8], sway: 1.3 },
  bracket: { tint: [0.95, 0.9, 0.85], through: 0.2 },
  mushroom: { tint: [0.9, 0.85, 0.85], through: 0.5 },
  bramble: { tint: [0.75, 0.68, 0.7], through: 0 },
  briar: { tint: [0.75, 0.68, 0.7], through: 0 },
  deadfern: { tint: [0.75, 0.62, 0.52], through: 0.7 },
  shrub: { tint: [0.62, 0.56, 0.55], through: 0 },
  seedhead: { tint: [0.95, 0.78, 0.58], dry: 0.5, through: 0.5 },
  deadgrass: { tint: [0.8, 0.6, 0.42], dry: 0.85, through: 0.7, sway: 1.2 },
  deadleaf: { tint: [1, 0.85, 0.7], through: 0.4 },
  duskleaf: { tint: [0.9, 0.8, 0.75], through: 0.2 },
  twig: { tint: [0.8, 0.75, 0.7], through: 0 },
  vine: { tint: [0.95, 1, 0.85], sway: 1.3 },
  barevine: { tint: [0.7, 0.65, 0.65], through: 0, sway: 1.2 },
  rootlets: { tint: [0.75, 0.62, 0.5], through: 0.2, shadow: false },
  lantern: { tint: [0.6, 0.2, 0.05], shadow: false, sway: 1.4, shines: [1.7, 0.5, 0.06] },
  gloombell: { tint: [0.2, 0.1, 0.5], shadow: false, sway: 1.4, shines: [0.55, 0.2, 1.9] },
  pearls: { tint: [0.75, 1, 0.8], shadow: false, sway: 1, shines: [0.1, 0.42, 0.3] },
  tendril: { tint: [0.45, 0.8, 0.62], shadow: false, sway: 1.1, shines: [0.12, 1, 0.75] },
  glowcap: { tint: [0.6, 0.9, 0.7], shadow: false, sway: 0, shines: [0.12, 0.95, 0.6] },
  sprig: { tint: [0.72, 0.7, 0.55], shadow: false, through: 0.8 },
  daisy: { tint: [1.05, 1.02, 0.95], shadow: false, sway: 0.5 },
};

export function createFoliage(
  assets: JungleAssets,
  influence: Influence,
): { group: THREE.Group; face: (camera: THREE.Camera) => void } {
  const group = new THREE.Group();
  const plants: {
    mesh: THREE.InstancedMesh;
    whole: THREE.BufferGeometry;
    thin: THREE.BufferGeometry;
  }[] = [];
  for (const [name, spots] of Object.entries(assets.placements)) {
    const kind = name.replace(/_\d+$/, "");
    const look = LOOKS[kind];
    if (!look) throw new Error(`no look for ${kind}`);
    const whole = shapeOf(assets, name);
    const mesh = plant(assets, influence, whole, look, spots);
    plants.push({ mesh, whole, thin: thinned(whole, THIN, COARSE) });
    group.add(mesh);
  }
  const eye = new THREE.Vector3();
  let far = false;
  return {
    group,
    face: (camera) => {
      eye.setFromMatrixPosition(camera.matrixWorld);
      const away = NEAREST.distanceToPoint(eye);
      const now = away > (far ? FAR - 1 : FAR);
      if (now === far) return;
      far = now;
      for (const { mesh, whole, thin } of plants) mesh.geometry = far ? thin : whole;
    },
  };
}

export function createBlooms(assets: JungleAssets, influence: Influence): THREE.InstancedMesh {
  const spots: Placement[] = [];
  const perSide = 5;
  for (let square = 0; square < 64; square++) {
    const { x: cx, z: cz } = squareCenter(square);
    for (let i = 0; i < perSide * 4; i++) {
      const jitter = (salt: number) => {
        const value = Math.sin(square * 12.9898 + i * 78.233 + salt * 37.719) * 43758.5453;
        return value - Math.floor(value) - 0.5;
      };
      const along = ((i % perSide) + 0.5 + jitter(1) * 0.7) / perSide - 0.5;
      const out = 0.77 + jitter(2) * 0.12;
      const turn = (Math.floor(i / perSide) * Math.PI) / 2;
      const x = cx + Math.cos(turn) * out - Math.sin(turn) * along * 1.55;
      const z = cz + Math.sin(turn) * out + Math.cos(turn) * along * 1.55;
      const y = assets.heightAt(x, z) - 0.006;
      spots.push([
        x,
        y,
        z,
        jitter(3) * 6.28,
        1.35 + jitter(4) * 0.7,
        0,
        jitter(5) * 0.3,
        jitter(6) * 0.3,
      ]);
    }
  }
  const look: Look = { tint: [1.05, 1.1, 0.85], shadow: false, sway: 0.6, blooming: true };
  return plant(assets, influence, shapeOf(assets, "daisy_0"), look, spots);
}

export function plant(
  assets: JungleAssets,
  influence: Influence,
  shape: THREE.BufferGeometry,
  look: Look,
  spots: Placement[],
  roaming?: Roaming,
): THREE.InstancedMesh {
  const { maps } = assets;
  const { time } = influence;
  const roots = new Float32Array(spots.length * 4);
  spots.forEach(([x, y, z, , , side], i) => {
    roots.set([x, y, z, side], i * 4);
  });
  const own = instancedBufferAttribute<"vec4">(new THREE.InstancedBufferAttribute(roots, 4));
  const root = roaming ? own.add(vec4(roaming.spot, 0)) : own;
  const paint = attribute<"vec4">("color", "vec4");
  const variety = root.x.mul(12.9).add(root.z.mul(78.2)).sin().mul(43758.5).fract();
  const at = uv();
  const base = detail(maps.leaf_albedo, at).rgb;
  const surface = detail(maps.leaf_surface, at).rgb;
  const home = root.xz.clamp(-7.95, 7.95);
  const outcast = influence.outcast(home).toVertexStage();
  const wilt = smoothstep(0.45, 1, outcast)
    .mul(roaming ? 0 : 0.55)
    .add(dial(look.dry ?? 0))
    .min(1);
  const grey = dot(base, vec3(0.3, 0.55, 0.15));
  const faded = mix(base, vec3(grey).mul(vec3(0.95, 0.72, 0.45)), wilt);
  const glowing = smoothstep(0.9, 1, paint.y);
  const shade = paint.z.mul(paint.y.sub(0.5).mul(0.5).add(1)).mul(variety.mul(0.4).add(0.8));
  const hue = vec3(variety.mul(0.22).add(0.9), 1, variety.mul(-0.2).add(1.05));
  const tint = dye(look.tint);
  const color = faded
    .mul(look.shines ? mix(vec3(0.9, 1, 0.8), tint, glowing) : tint)
    .mul(hue)
    .mul(shade);

  const material = new THREE.MeshSSSNodeMaterial({ side: THREE.DoubleSide });
  material.colorNode = color;
  if (!look.shines) material.normalNode = normalMap(detail(maps.leaf_normal, at), vec2(0.8));
  material.roughnessNode = surface.g.sub(dial(look.shine ?? 0)).max(0.46);
  material.metalnessNode = float(0);
  material.aoNode = paint.z.clamp(0.2, 1);
  const through = dial(look.through ?? 1);
  material.thicknessColorNode = color
    .mul(vec3(1.5, 1.45, 0.7))
    .mul(surface.b)
    .mul(through);
  material.thicknessDistortionNode = float(0.35);
  material.thicknessAmbientNode = float(0.12);
  material.thicknessAttenuationNode = float(1);
  material.thicknessPowerNode = float(3.5);
  material.thicknessScaleNode = float(1.6);

  const owner = root.w;
  const wanted = owner.greaterThan(0).select(outcast, outcast.oneMinus());
  const grown = smoothstep(0.35, 0.75, wanted.add(variety.sub(0.5).mul(0.35)));
  const lit = influence.glow(root.xz).mul(influence.prey(root.xz).oneMinus());
  const opened = smoothstep(variety.mul(0.55), variety.mul(0.55).add(0.45), lit);
  const settled = look.blooming ? opened : owner.abs().greaterThan(1.5).select(grown, float(1));
  const grow = roaming
    ? smoothstep(variety.mul(0.45), variety.mul(0.45).add(0.55), roaming.risen)
    : settled;
  if (look.blooming) material.emissiveNode = color.mul(vec3(0.95, 1.1, 0.5)).mul(1.5);
  if (look.shines) {
    const pulse = time.mul(0.7).add(variety.mul(6.28)).sin().mul(0.22).add(0.78);
    const lip = paint.z.sub(0.55).div(0.6).clamp(0, 1);
    const stamen = smoothstep(1.17, 1.25, paint.z);
    const veins = at.x
      .mul(4)
      .fract()
      .mul(Math.PI * 15)
      .sin()
      .abs()
      .sqrt()
      .mul(0.5)
      .add(0.5);
    const rim = positionViewDirection.dot(normalViewGeometry).abs().oneMinus();
    const outside = lip.pow(1.5).mul(0.85).add(0.08).mul(veins).mul(rim.mul(0.8).add(0.5));
    const inside = lip.oneMinus().mul(1.1).add(0.8);
    const strength = frontFacing.select(outside, inside).add(stamen.mul(1.6));
    material.emissiveNode = dye(look.shines)
      .mul(vec3(1, variety.mul(0.7).add(0.65), 1))
      .mul(glowing)
      .mul(pulse)
      .mul(strength);
  }
  const press = influence.press(root.xz);
  const inside = smoothstep(8.6, 8.4, root.x.abs().max(root.z.abs()));
  const squash = roaming ? float(1) : press.mul(inside).mul(0.78).oneMinus();
  const local = positionLocal.sub(own.xyz);
  const gust = time.mul(0.35).add(root.x.mul(0.25)).add(root.z.mul(0.15)).sin().mul(0.5).add(0.75);
  const phase = paint.w.mul(6.28).add(variety.mul(6.28));
  const flutter = time
    .mul(1.7)
    .add(phase)
    .sin()
    .mul(0.6)
    .add(time.mul(3.9).add(phase.mul(2.3)).sin().mul(0.25));
  const bend = flutter
    .mul(gust)
    .mul(paint.x)
    .mul(dial(0.028 * (look.sway ?? 1)));
  material.positionNode = swaying(
    root.xyz
      .add(local.mul(vec3(grow, grow.mul(squash), grow)))
      .add(vec3(bend, bend.abs().mul(-0.25), bend.mul(0.7))),
  );

  const mesh = new THREE.InstancedMesh(shape, material, spots.length);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = "YXZ";
  spots.forEach(([x, y, z, spin, scale, , tiltX, tiltZ], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(tiltX, spin, tiltZ);
    const stretch = Math.sin(x * 91.7 + z * 47.3);
    const lean = Math.sin(x * 37.1 - z * 63.9);
    dummy.scale.set(
      scale * (1 + stretch * 0.14),
      scale * (1 - stretch * 0.12) * (look.tall ?? 1),
      scale * (1 + lean * 0.14),
    );
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.castShadow = look.shadow ?? true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
