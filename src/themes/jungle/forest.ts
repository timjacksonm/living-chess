import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  attribute,
  cameraPosition,
  cross,
  dot,
  exp,
  float,
  frontFacing,
  mix,
  mx_noise_float,
  normalWorldGeometry,
  positionGeometry,
  positionLocal,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { leavesNoMotion, swaying } from "../../render/motion.ts";
import { thinned } from "../../render/thin.ts";
import { type JungleAssets, shapeOf } from "./assets.ts";
import type { Influence } from "./influence.ts";
import { seeded } from "./seeded.ts";

const OPENING = 24;
const GOLDEN = 2.399963;
const WEDGES = 6;
const DEEP = -30;
const CANOPY = 46;
const OVERHEAD = 30;
export const EYE_LEVEL = { fading: 24, over: 32 };
const LIT = 190;
const POOL = 1024;
const HOLES = 26;
const DISTANT = 44;
const NEARER = { share: 0.4, slip: 0.05 };
const FARTHER = { share: 0.1, slip: 0.13 };
const SOFTENED = 1.2;

const LAYERS = ["near", "far", "overhead"] as const;

export type Spot = [x: number, y: number, z: number, spin: number, scale: number, tilt: number];
type Color = THREE.Node<"vec3">;
type Layer = (typeof LAYERS)[number];
interface Beam {
  x: number;
  z: number;
  wide: number;
  strong: number;
}

const soft = (t: number) => t * t * (3 - 2 * t);
const step = (from: number, to: number, value: number) =>
  soft(Math.min(1, Math.max(0, (value - from) / (to - from))));

const wedgeOf = ([x, , z]: Spot) =>
  Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * WEDGES) % WEDGES;

function layerOf(name: string, [x, y, z]: Spot): Layer {
  if (name.startsWith("cloud") && y > OVERHEAD) return "overhead";
  return Math.hypot(x, y, z) > DISTANT ? "far" : "near";
}

function bedAt(x: number, z: number): number {
  const far = Math.hypot(x, z);
  const rolling = Math.sin(x * 0.13 + 1.7) * Math.cos(z * 0.11) * 2.2;
  return -23 + 9 * step(12, 34, far) + 20 * step(34, 100, far) + rolling;
}

function mistToward(
  ray: Color,
  toSun: THREE.Vector3,
  { sunshine, flash, cloud }: Influence["sky"],
): Color {
  const sun = vec3(toSun.x, toSun.y, toSun.z);
  const sunward = dot(ray, sun).max(0);
  const heading = ray.xz.div(ray.xz.length().max(0.001));
  const flat = dot(heading, sun.xz.normalize()).mul(0.5).add(0.5).clamp(0, 1);
  const deep = mix(vec3(0.007, 0.022, 0.013), vec3(0.016, 0.034, 0.016), flat);
  const level = mix(vec3(0.022, 0.056, 0.042), vec3(0.085, 0.115, 0.045), flat.pow(1.8));
  const high = mix(vec3(0.06, 0.12, 0.075), vec3(0.3, 0.34, 0.13), flat.pow(1.6));
  return mix(deep, level, smoothstep(-0.8, 0.05, ray.y))
    .add(high.sub(level).mul(smoothstep(0.03, 0.8, ray.y)))
    .add(vec3(1.6, 1.3, 0.55).mul(sunward.pow(14)).mul(sunshine))
    .add(vec3(0.16, 0.16, 0.06).mul(sunward.pow(3)).mul(sunshine))
    .mul(mix(vec3(1), vec3(0.68, 0.76, 0.82), cloud))
    .mul(flash.mul(2.2).add(1));
}

function castBeams(): Beam[] {
  const random = seeded(1213);
  const beams: Beam[] = [];
  for (let i = 0; i < HOLES; i++) {
    const angle = i * GOLDEN + random() * 0.5;
    const far = 21 + 52 * ((i + 0.5) / HOLES) ** 0.9;
    const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far];
    const rays = 3 + Math.floor(random() * 4);
    for (let k = 0; k < rays; k++) {
      const [turn, out] = [random() * 6.28, k === 0 ? 0 : 2 + random() * 5];
      beams.push({
        x: x + Math.cos(turn) * out,
        z: z + Math.sin(turn) * out,
        wide: k === 0 ? 2 + random() * 1.4 : 0.5 + random() * 1.1,
        strong: 0.5 + 0.5 * random(),
      });
    }
  }
  return beams;
}

function poolsOf(beams: readonly Beam[], toSun: THREE.Vector3): THREE.DataTexture {
  const random = seeded(98);
  const data = new Uint8Array(POOL * POOL);
  const drop = (x: number, z: number, wide: number, strong: number) => {
    const [cx, cz] = [(x / LIT + 0.5) * POOL, (z / LIT + 0.5) * POOL];
    const reach = (wide / LIT) * POOL;
    for (let v = Math.floor(cz - reach); v <= cz + reach; v++)
      for (let u = Math.floor(cx - reach); u <= cx + reach; u++) {
        if (u < 0 || v < 0 || u >= POOL || v >= POOL) continue;
        const near = 1 - Math.hypot(u - cx, v - cz) / reach;
        const at = v * POOL + u;
        if (near > 0) data[at] = Math.min(255, data[at]! + 255 * strong * step(0, 0.8, near));
      }
  };
  const around = (x: number, z: number, wide: number, strong: number) => {
    drop(x, z, wide * 1.2, strong);
    for (let i = 0; i < 9; i++) {
      const [turn, out] = [random() * 6.28, wide * (1 + 2.4 * random())];
      drop(x + Math.cos(turn) * out, z + Math.sin(turn) * out, 0.7 + random(), 0.7 * strong);
    }
  };
  for (const { x, z, wide, strong } of beams) around(x, z, wide, strong);
  for (let i = 0; i < 24; i++) {
    const [turn, out] = [i * GOLDEN, 14 + 20 * random()];
    const [x, z] = [Math.cos(turn) * out, Math.sin(turn) * out];
    const down = (bedAt(x, z) + 4) / toSun.y;
    around(x - toSun.x * down, z - toSun.z * down, 0.7 + 1.3 * random(), 0.2 + 0.35 * random());
  }
  for (let i = 0; i < 900; i++) {
    const [turn, out] = [random() * 6.28, 13 + 80 * Math.sqrt(random())];
    drop(Math.cos(turn) * out, Math.sin(turn) * out, 0.6 + 0.8 * random(), 0.35 * random());
  }
  const map = new THREE.DataTexture(data, POOL, POOL, THREE.RedFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function placed([x, y, z, spin, scale, tilt]: Spot): THREE.Matrix4 {
  const turn = new THREE.Euler(tilt, spin, tilt * 0.6, "YXZ");
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(turn),
    new THREE.Vector3().setScalar(scale),
  );
}

export function plantForest(): Record<string, Spot[]> {
  const random = seeded(77);
  const spots: Record<string, Spot[]> = {};
  const put = (name: string, x: number, y: number, z: number, scale: number, tilt = 0) => {
    (spots[name] ??= []).push([x, y, z, random() * 6.28, scale, (random() * 2 - 1) * tilt]);
  };
  const spread = (
    count: number,
    from: number,
    to: number,
    place: (x: number, z: number, far: number, i: number) => void,
  ) => {
    const turn = random() * 6.28;
    for (let i = 0; i < count; i++) {
      const share = (i + 0.5) / count;
      const far = Math.sqrt(from * from + (to * to - from * from) * share) + random() * 2.5;
      const angle = turn + i * GOLDEN + random() * 0.35;
      place(Math.cos(angle) * far, Math.sin(angle) * far, far, i);
    }
  };
  const pick = (names: readonly string[], i: number) => names[i % names.length]!;

  spread(32, 55, 104, (x, z, _, i) => {
    const scale = 0.85 + random() * 0.5;
    put(pick(["giant_a", "giant_b", "giant_c"], i), x, 0, z, scale);
    for (let k = 0; k < 9; k++) {
      const turn = random() * 6.28;
      const out = 3 * scale;
      const y = -12 + k * 5.4 + random() * 5;
      const size = 0.24 + random() * 0.3;
      put("cloud_b", x + Math.cos(turn) * out, y, z + Math.sin(turn) * out, size, 0.25);
    }
  });

  spread(46, 0, 22, (x, z, _, i) => {
    put(
      pick(["thicket", "taro", "treefern"], i),
      x,
      -26 + random() * 3,
      z,
      1.4 + random() * 0.6,
      0.2,
    );
  });
  spread(190, 9, 46, (x, z, far, i) => {
    const low = bedAt(x, z);
    const size = 0.75 + random() * 0.5 + far * 0.006;
    if (i % 9 === 3) put("banana", x, low - 3.5, z, size * 1.05, 0.1);
    else if (i % 9 === 6) put("treefern", x, low + 5 + random() * 2, z, size * 1.15, 0.12);
    else if (i % 9 === 8) put("palm_b", x, low + 3.6 + random(), z, size * 1.2, 0.1);
    else if (i % 3 === 1) put("taro", x, low + 1, z, size * 1.35, 0.15);
    else put("thicket", x, low, z, size * 1.25, 0.15);
  });
  spread(210, 44, 104, (x, z, far, i) => {
    const low = bedAt(x, z);
    const size = 1.3 + random() * 0.8 + (far - 40) * 0.012;
    if (i % 8 === 2) put("banana", x, low - 2, z, size, 0.1);
    else if (i % 8 === 5) put("treefern", x, low + 7, z, size, 0.12);
    else if (i % 8 === 7) put("palm_a", x, low + 9 + random() * 10, z, 0.9 + random() * 0.5, 0.12);
    else put("thicket", x, low + random() * 4, z, size * 1.3, 0.2);
  });
  spread(76, 46, 100, (x, z, far, i) => {
    const y = -9 + 20 * random() + far * 0.12;
    put(pick(["sapling_a", "sapling_b"], i), x, y, z, 0.9 + random() * 0.6, 0.1);
  });
  spread(300, OPENING + 1, 112, (x, z, far, i) => {
    const y = CANOPY - 6 + random() * 13 - far * 0.05;
    put(pick(["cloud_a", "cloud_b"], i), x, y, z, 1.1 + random() * 0.9, 0.25);
  });
  spread(90, 40, 88, (x, z) => {
    put("curtain", x, 24 + random() * 15, z, 1 + random() * 1.3);
  });
  return spots;
}

export interface Forest {
  group: THREE.Group;
  beams: THREE.InstancedMesh;
  face: (camera: THREE.Camera) => void;
}

export function createForest(assets: JungleAssets, { sun: toSun, time, sky }: Influence): Forest {
  const { maps } = assets;
  const group = new THREE.Group();
  const overhead = new THREE.Group();
  const eye = new THREE.Vector3();
  const paint = attribute<"vec4">("color", "vec4");
  const own = attribute<"float">("own", "float");
  const sun = vec3(toSun.x, toSun.y, toSun.z);
  const slope = vec2(toSun.x / toSun.y, toSun.z / toSun.y);
  const rays = castBeams();
  const pools = poolsOf(rays, toSun);
  const at = positionWorld;
  const normal = normalWorldGeometry;
  const facing = dot(normal, sun);

  const veil = () => {
    const drift = at.x
      .mul(0.09)
      .add(time.mul(0.07))
      .sin()
      .mul(at.z.mul(0.083).add(at.y.mul(0.11)).sin())
      .mul(0.6);
    const thick = at.xz
      .length()
      .sub(22)
      .max(0)
      .mul(sky.mist.mul(0.016).add(sky.rain.mul(0.012)).add(0.0135))
      .mul(drift.mul(0.6).add(1));
    const low = smoothstep(-10, DEEP, at.y).mul(1.7).mul(drift.mul(0.8).add(1).max(0.1));
    return exp(thick.add(low).negate()).oneMinus().toVertexStage();
  };
  const haze = () => mistToward(at.sub(cameraPosition).normalize(), toSun, sky).toVertexStage();
  const open = () => {
    const well = exp(at.xz.length().div(40).pow(2).negate()).mul(0.5);
    return smoothstep(-26, CANOPY, at.y).max(well);
  };
  const skylight = (): Color =>
    vec3(0.26, 0.42, 0.3)
      .mul(normal.y.mul(0.5).add(0.62))
      .mul(open().pow(1.4).mul(1.25).add(0.05))
      .mul(sky.flash.mul(1.6).add(1))
      .toVertexStage();
  const sunny = vec3(7.5, 5.7, 2.9).mul(sky.sunshine);
  const pool = () =>
    texture(pools, at.xz.sub(slope.mul(at.y)).div(LIT).add(0.5))
      .level(float(0))
      .r.mul(smoothstep(-24, 0, at.y).mul(0.65).add(0.35));

  const wood = new THREE.MeshBasicNodeMaterial();
  wood.colorNode = Fn(() => {
    const bark = texture(maps.bark_albedo, uv()).rgb;
    const relief = texture(maps.bark_relief, uv()).b;
    const moss = texture(maps.moss_albedo, uv().mul(1.7)).rgb;
    const patch = mx_noise_float(at.mul(0.16)).add(mx_noise_float(at.mul(0.7)).mul(0.5));
    const damp = patch
      .add(normal.y.mul(0.9))
      .add(smoothstep(14, -20, at.y).mul(0.4))
      .toVertexStage();
    const cover = smoothstep(0.1, 0.5, damp.add(relief.sub(0.5).mul(0.7)));
    const skin = mix(bark.mul(vec3(1, 0.95, 0.85)), moss.mul(vec3(0.8, 0.85, 0.6)), cover);
    const light = skylight().add(sunny.mul(pool()).mul(facing.max(0).toVertexStage()));
    return mix(skin.mul(light).mul(paint.z).mul(relief.mul(0.7).add(0.45)), haze(), veil());
  })();

  const leaves = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  leaves.colorNode = Fn(() => {
    const hue = vec3(own.mul(0.25).add(0.82), 1, own.mul(-0.25).add(0.85))
      .mul(paint.y.mul(0.5).add(0.75))
      .mul(paint.z)
      .toVertexStage();
    const lean = facing.toVertexStage();
    const seen = frontFacing.select(lean, lean.negate());
    const through = seen
      .negate()
      .max(0)
      .mul(vec3(1.3, 1.4, 0.4));
    const light = skylight().add(sunny.mul(pool()).mul(through.add(seen.max(0))));
    return mix(
      texture(maps.leaf_albedo, uv()).bias(float(SOFTENED)).rgb.mul(hue).mul(light),
      haze(),
      veil(),
    );
  })();
  const breath = time.mul(0.6).add(own.mul(40)).add(paint.w.mul(6.28)).sin();
  const shiver = time.mul(1.9).add(own.mul(90)).add(paint.w.mul(17)).sin().mul(0.3);
  const bend = breath.add(shiver).mul(paint.x).mul(0.09);
  leaves.positionNode = swaying(positionLocal.add(vec3(bend, bend.abs().mul(-0.3), bend.mul(0.6))));

  const raise = (name: string, layer: Layer, whole: THREE.BufferGeometry, spots: Spot[]) => {
    const shape = new THREE.BufferGeometry();
    for (const [key, values] of Object.entries(whole.attributes)) shape.setAttribute(key, values);
    shape.setIndex(whole.index);
    const mesh = new THREE.InstancedMesh(
      shape,
      name.startsWith("giant") ? wood : leaves,
      spots.length,
    );
    const marks = new Float32Array(spots.length);
    spots.forEach((spot, i) => {
      const [x, , z] = spot;
      mesh.setMatrixAt(i, placed(spot));
      const mark = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
      marks[i] = mark - Math.floor(mark);
    });
    shape.setAttribute("own", new THREE.InstancedBufferAttribute(marks, 1));
    mesh.computeBoundingSphere();
    mesh.renderOrder = 1;
    (layer === "overhead" ? overhead : group).add(mesh);
  };
  for (const [name, spots] of Object.entries(plantForest())) {
    const whole = shapeOf(assets, name);
    const { x, y, z } = new THREE.Box3()
      .setFromBufferAttribute(whole.getAttribute("position") as THREE.BufferAttribute)
      .getSize(new THREE.Vector3());
    const [near, far] = [NEARER, FARTHER].map(({ share, slip }) =>
      thinned(whole, share, slip / Math.max(x, y, z), "kept"),
    ) as [THREE.BufferGeometry, THREE.BufferGeometry];
    for (const layer of LAYERS) {
      const wedges: Spot[][] = Array.from({ length: WEDGES }, () => []);
      for (const spot of spots.filter((one) => layerOf(name, one) === layer))
        wedges[wedgeOf(spot)]?.push(spot);
      for (const wedge of wedges)
        if (wedge.length > 0) raise(name, layer, layer === "near" ? near : far, wedge);
    }
  }

  const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  dome.colorNode = Fn(() => {
    const ray = positionWorld.sub(cameraPosition).normalize();
    const color = mistToward(ray, toSun, sky).toVar();
    If(ray.y.greaterThan(0.2), () => {
      const plane = ray.xz.div(ray.y).mul(2.2);
      const leafy = mx_noise_float(vec2(plane)).add(mx_noise_float(vec2(plane.mul(3.1))).mul(0.5));
      const gaps = smoothstep(0.1, 0.55, leafy).mul(smoothstep(0.2, 0.7, ray.y));
      color.addAssign(vec3(0.9, 1.15, 0.85).mul(gaps));
    });
    return color;
  })();
  const vault = new THREE.Mesh(new THREE.SphereGeometry(190, 48, 32), dome);
  vault.renderOrder = 1;
  const strength = uniform(1);
  const beams = shine(rays, toSun, time, strength.mul(sky.sunshine).mul(sky.mist.mul(0.9).add(1)));
  overhead.add(beams);
  group.add(vault, overhead);
  return {
    group,
    beams,
    face: (camera) => {
      const { y } = eye.setFromMatrixPosition(camera.matrixWorld);
      overhead.visible = y < EYE_LEVEL.over;
      strength.value = step(EYE_LEVEL.over, EYE_LEVEL.fading, y);
    },
  };
}

function shine(
  beams: readonly Beam[],
  toSun: THREE.Vector3,
  time: THREE.Node<"float">,
  strength: THREE.Node<"float">,
): THREE.InstancedMesh {
  const shape = new THREE.PlaneGeometry(1, 1, 1, 24).translate(0, 0.5, 0);
  const feet = new Float32Array(beams.length * 4);
  beams.forEach(({ x, z, wide, strong }, i) => {
    feet.set([x, z, wide, strong], i * 4);
  });
  shape.setAttribute("foot", new THREE.InstancedBufferAttribute(feet, 4));
  const foot = attribute<"vec4">("foot", "vec4");
  const sun = vec3(toSun.x, toSun.y, toSun.z);
  const height = positionGeometry.y.mul(CANOPY - DEEP).add(DEEP);
  const middle = vec3(foot.x, 0, foot.y).add(sun.mul(height.div(toSun.y)));
  const side = cross(sun, cameraPosition.sub(middle)).normalize();
  const along = varying(positionGeometry.y);
  const across = varying(positionGeometry.x.mul(2));
  const place = middle.add(side.mul(positionGeometry.x).mul(foot.z).mul(2.2));
  const nearness = varying(cameraPosition.sub(middle).length());
  const thin = varying(exp(middle.xz.length().sub(22).max(0).mul(-0.011)));
  const toward = varying(dot(middle.sub(cameraPosition).normalize(), sun).max(0));

  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  material.positionNode = place;
  material.colorNode = Fn(() => {
    const round = across.mul(across).oneMinus().max(0);
    const threads = mx_noise_float(vec2(across.mul(2.6).add(foot.x), time.mul(0.05).add(foot.y)));
    const smoke = mx_noise_float(
      vec2(across.mul(0.8).add(foot.y), along.mul(9).sub(time.mul(0.06)).add(foot.x)),
    );
    const ends = smoothstep(0.08, 0.4, along).mul(smoothstep(1, 0.86, along));
    const body = round.pow(1.6).mul(threads.mul(0.9).add(0.8).max(0));
    return vec3(1, 0.8, 0.4)
      .mul(body)
      .mul(smoke.mul(0.7).add(0.75).max(0.1))
      .mul(ends)
      .mul(foot.w)
      .mul(strength)
      .mul(thin)
      .mul(smoothstep(6, 22, nearness))
      .mul(toward.max(0).pow(2.5).mul(0.46).add(0.105));
  })();
  material.mrtNode = leavesNoMotion;
  const mesh = new THREE.InstancedMesh(shape, material, beams.length);
  const still = new THREE.Matrix4();
  beams.forEach((_, i) => {
    mesh.setMatrixAt(i, still);
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}
