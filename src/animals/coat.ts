import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  bumpMap,
  cameraPosition,
  cross,
  float,
  floor,
  fract,
  fwidth,
  hash,
  instanceIndex,
  interleavedGradientNoise,
  length,
  max,
  mix,
  mx_noise_float,
  normalLocal,
  normalView,
  normalWorld,
  positionGeometry,
  positionLocal,
  positionPrevious,
  positionViewDirection,
  positionWorld,
  screenCoordinate,
  smoothstep,
  tangentLocal,
  texture,
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { AnimalModel } from "./model.ts";
import { dial, dye } from "../render/dial.ts";
import type { Species } from "./species.ts";

export const LAYERS = 18;
export interface Wear {
  eye: THREE.Vector3;
  wind: THREE.Vector3;
  layers: number;
  thicken: number;
  stains: readonly [THREE.Vector4, THREE.Vector4];
  overgrown: number;
  lit: number;
}

const worn = new WeakMap<THREE.Object3D, Wear>();
export const putOn = (mesh: THREE.Object3D, wear: Wear) => {
  worn.set(mesh, wear);
};

const wearOf = (object: THREE.Object3D | null) => (object ? worn.get(object) : undefined);
const ownNumber = (start: number, pick: (wear: Wear) => number) =>
  uniform(start).onObjectUpdate(({ object }) => {
    const wear = wearOf(object);
    return wear && pick(wear);
  });
const ownVector = (pick: (wear: Wear) => THREE.Vector3) =>
  uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => {
    const wear = wearOf(object);
    return wear && pick(wear);
  });
const ownStain = (which: 0 | 1) =>
  uniform(new THREE.Vector4()).onObjectUpdate(({ object }) => wearOf(object)?.stains[which]);

export interface Coat {
  skin: THREE.Material;
  fur: THREE.Material;
  hair: THREE.Material;
  whisker: THREE.Material;
  eyes: THREE.Material;
  hard: THREE.Material;
  dress: THREE.Material;
}

const shifted = (offset: THREE.Node<"vec3">): THREE.Node<"vec3"> =>
  Fn(() => {
    const step = offset.toVar();
    positionPrevious.addAssign(step);
    return positionLocal.add(step);
  })();

const GLINT = 0.6;
const HALO = [1, 0.6, 0.2] as const;

export interface Surroundings {
  leaves: THREE.Texture;
  toSun: THREE.Vector3;
  wet: THREE.Node<"float">;
}

export function createCoat(
  model: AnimalModel,
  species: Species,
  { leaves, toSun, wet: soaked }: Surroundings,
): Coat {
  const eye = ownVector((wear) => wear.eye);
  const wind = ownVector((wear) => wear.wind);
  const layers = ownNumber(LAYERS, (wear) => wear.layers);
  const thicken = ownNumber(1, (wear) => wear.thicken);
  const overgrown = ownNumber(0, (wear) => wear.overgrown);
  const lit = ownNumber(0, (wear) => wear.lit);
  const edge = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus();
  const halo = vec3(...HALO)
    .mul(edge.pow(3).mul(0.3))
    .mul(lit);
  const stains = [ownStain(0), ownStain(1)];
  const { size, fur: hairs } = species;
  const hide = dial(species.hide);
  const grain = dial(1 / size);
  const spot = varying(uniform(model.frame).mul(vec4(positionGeometry, 1)).xyz);
  const patchy = mx_noise_float(spot.mul(grain.mul(26)));
  const runs = mx_noise_float(spot.mul(vec3(34, 6, 34).mul(grain)));
  const clots = patchy
    .mul(0.34)
    .add(runs.mul(0.4))
    .add(mx_noise_float(spot.mul(grain.mul(80))).mul(0.36));
  const bloody = stains
    .map((stain) => {
      const away = length(spot.sub(stain.xyz).mul(vec3(1, 0.62, 1)));
      return smoothstep(float(1), float(0.62), away.div(stain.w.max(1e-4)).add(clots));
    })
    .reduce((all, one) => max(all, one));
  const mossy = smoothstep(
    float(-0.12),
    float(0.12),
    overgrown.mul(1.7).sub(0.8).sub(patchy.mul(0.7)),
  );
  const changed = (color: THREE.Node<"vec3">) => {
    const wet = mix(
      color,
      mix(
        vec3(0.012, 0.0012, 0.001),
        vec3(0.052, 0.0016, 0.0012),
        smoothstep(-0.35, 0.3, runs),
      ).add(color.mul(vec3(0.14, 0.02, 0.014))),
      bloody.mul(0.93),
    );
    const moss = vec3(0.055, 0.095, 0.014).mul(patchy.mul(0.7).add(1));
    return mix(wet, moss, mossy).mul(soaked.mul(-0.3).add(1));
  };
  const facingSun = normalWorld.dot(vec3(toSun.x, toSun.y, toSun.z));
  const furShade = Fn(([shadow]: [THREE.Node<"float">]) =>
    shadow.mul(smoothstep(0, 0.55, facingSun)),
  );
  const at = uv();
  const albedo = texture(model.albedo, at);
  const data = texture(model.coat, at);

  const skin = new THREE.MeshPhysicalNodeMaterial();
  const bare = data.g;
  const lie = data.b.sub(0.5).mul(bare.oneMinus());
  skin.colorNode = changed(
    albedo.rgb
      .mul(mix(float(1), float(0.62), smoothstep(0.08, 0.4, data.r)))
      .mul(lie.mul(0.9).add(1)),
  );
  if (species.hide > 0) skin.normalNode = bumpMap(data.b.mul(bare), hide.mul(6));
  skin.roughnessNode = mix(
    mix(float(0.95), hide.mul(0.3).add(0.52), bare),
    hide.mul(0.2).add(0.42),
    bloody,
  ).mul(soaked.mul(-0.3).add(1));
  skin.specularIntensityNode = mix(float(0.4), float(1), bare);
  skin.clearcoatNode = smoothstep(0.55, 0.95, bare).mul(hide.oneMinus().mul(0.08));
  skin.clearcoatRoughnessNode = float(0.35);
  skin.emissiveNode = halo;
  Object.assign(skin, { receivedShadowNode: furShade });

  const fur = new THREE.MeshPhysicalNodeMaterial();
  const layer = layers.sub(float(instanceIndex)).div(layers);
  const height = varying(layer);
  const rough = mx_noise_float(spot.mul(grain.mul(29)));
  const reach = texture(model.coat, at)
    .level(float(1))
    .r.mul(dial(hairs.long))
    .mul(rough.mul(0.22).add(1));
  fur.positionNode = shifted(
    normalLocal
      .normalize()
      .mul(reach.mul(layer.mul(0.62)))
      .add(tangentLocal.normalize().mul(reach.mul(layer.mul(layer).mul(0.95)))),
  );
  const cells = at.mul(dial(model.grain / hairs.thick));
  const cell = floor(cells);
  const seed = cell.x.add(cell.y.mul(4099));
  const middle = vec2(hash(seed), hash(seed.add(71)))
    .mul(0.5)
    .add(0.25);
  const tall = hash(seed.add(143)).mul(0.62).add(0.38);
  const away = length(fract(cells).sub(middle));
  const thick = tall.sub(height).div(tall).max(0).sqrt().mul(0.52);
  const near = thick.sub(away);
  const share = float(1).sub(height).max(0).pow(1.25);
  const dither = interleavedGradientNoise(screenCoordinate.xy.add(height.mul(97)));
  const blur = smoothstep(0.55, 1.5, max(fwidth(cells.x), fwidth(cells.y)));
  const furry = data.r.greaterThan(0.045);
  fur.maskNode = furry.and(
    mix(
      near.greaterThan(0).select(float(1), float(0)),
      share.greaterThan(dither).select(float(1), float(0)),
      blur,
    ).greaterThan(0.5),
  );
  const shade = mix(float(0.42), float(1.12), height.pow(0.7));
  const ring = hash(seed.add(307)).mul(0.5).add(0.3);
  const flecked = dial(hairs.ticked);
  const ticked = smoothstep(0.24, 0.06, height.sub(ring).abs()).mul(flecked);
  const grizzle = mix(
    mix(vec3(1), vec3(0.62, 0.58, 0.55), flecked),
    vec3(2.5, 2.2, 1.75),
    ticked.mul(mix(float(1), float(0.4), blur)),
  );
  const vary = mix(hash(seed.add(211)).mul(0.36).add(0.82), float(1), blur);
  fur.colorNode = changed(
    albedo.rgb
      .mul(shade)
      .mul(grizzle)
      .mul(vary)
      .mul(varying(rough).mul(0.14).add(1))
      .mul(lie.mul(0.8).add(1)),
  );
  fur.roughnessNode = mix(float(0.72), float(0.5), bloody.max(soaked.mul(0.85)));
  fur.specularIntensityNode = float(0.4);
  fur.sheenNode = albedo.rgb.mul(0.35).mul(bloody.oneMinus()).mul(soaked.mul(-0.6).add(1));
  fur.sheenRoughnessNode = float(0.5);
  fur.emissiveNode = halo.mul(height);
  Object.assign(fur, { receivedShadowNode: furShade });

  const strand = (ink: THREE.Node<"vec4">, gloss: number) => {
    const material = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide });
    const along = at.y;
    const side = at.x.sub(0.5);
    const beat = spot.x.mul(5).add(spot.z.mul(9));
    const breeze = vec3(
      time.mul(1.7).add(beat).sin(),
      time.mul(2.3).add(beat).sin().mul(0.4),
      time.mul(1.3).sub(beat).cos(),
    ).mul(dial(0.005 * size));
    const facing = cross(tangentLocal, eye.sub(positionLocal)).normalize();
    material.positionNode = shifted(
      facing
        .mul(side.mul(ink.a).mul(thicken).mul(dial(hairs.strand)))
        .add(wind.add(breeze).mul(along.mul(along))),
    );
    const round = varying(side.mul(2));
    material.colorNode = changed(
      ink.rgb.mul(ink.rgb).mul(mix(float(1), float(0.6), round.mul(round))),
    );
    material.normalNode = normalView;
    material.roughnessNode = dial(gloss);
    material.specularIntensityNode = float(0.12);
    material.emissiveNode = vec3(...HALO)
      .mul(along.mul(0.16))
      .mul(lit);
    return material;
  };
  const ink = attribute<"vec4">("color", "vec4");
  const hair = strand(ink, 0.5);
  const whisker = strand(ink, 0.35);

  const eyes = new THREE.MeshPhysicalNodeMaterial();
  const flat = at.sub(0.5).mul(2);
  const spoke = length(flat);
  const front = ink.r;
  const blind = ink.g;
  const angle = flat.x.atan(flat.y);
  const fibre = mx_noise_float(vec2(angle.mul(9), spoke.mul(5)))
    .mul(0.5)
    .add(0.5);
  const [inner, outer] = species.iris;
  const amber = mix(dye(inner), dye(outer), smoothstep(0.34, 0.8, spoke));
  const pale = mix(amber, vec3(0.5, 0.42, 0.12), ink.b.mul(0.75));
  const milk = vec3(0.17, 0.19, 0.18);
  const iris = mix(pale, milk, blind.mul(0.72)).mul(fibre.mul(0.7).add(0.6));
  const limb = smoothstep(0.68, 0.82, spoke);
  const slit = uniform(new THREE.Vector2(...species.pupil));
  const pupil = smoothstep(0.92, 1.08, length(flat.div(slit)));
  const seen = mix(mix(vec3(0.004), milk.mul(0.55), blind), iris, pupil);
  const ball = mix(seen, vec3(0.05, 0.03, 0.02), limb);
  eyes.colorNode = mix(vec3(0.03, 0.018, 0.012), ball, smoothstep(0, 0.2, front));
  eyes.roughnessNode = float(0.6);
  eyes.specularIntensityNode = float(0.3);
  eyes.aoNode = smoothstep(0.95, 0.5, spoke).mul(smoothstep(0.75, 0.1, flat.y));
  eyes.clearcoatNode = float(1);
  eyes.clearcoatRoughnessNode = float(0.02);
  const viewer = cameraPosition.sub(positionWorld).normalize();
  const opening = viewer.add(vec3(toSun.x, toSun.y, toSun.z).mul(0.5)).add(vec3(0, 0.8, 0));
  const glint = smoothstep(
    0.974,
    0.995,
    viewer.add(opening.normalize()).normalize().dot(normalWorld),
  );
  eyes.emissiveNode = iris
    .mul(pupil)
    .mul(limb.oneMinus())
    .mul(0.05)
    .add(vec3(0.75, 0.86, 0.95).mul(glint).mul(blind.mul(-0.6).add(1)).mul(GLINT));

  const hard = new THREE.MeshPhysicalNodeMaterial();
  hard.colorNode = changed(ink.rgb.mul(ink.rgb));
  hard.roughnessNode = float(0.3);
  hard.emissiveNode = halo;
  hard.clearcoatNode = float(0.4);
  hard.clearcoatRoughnessNode = float(0.15);

  const dress = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide });
  dress.colorNode = texture(leaves, at)
    .rgb.mul(ink.b)
    .mul(mix(float(0.75), float(1.2), ink.g));
  dress.roughnessNode = float(0.6);

  return { skin, fur, hair, whisker, eyes, hard, dress };
}
