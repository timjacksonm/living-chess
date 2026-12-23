import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  attribute,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  max,
  mix,
  mx_noise_float,
  normalLocal,
  normalMap,
  normalize,
  positionLocal,
  pow,
  property,
  smoothstep,
  texture,
  transformNormalToView,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import { type Spread, detail, detailWithin, sharpened, spreadOf } from "../../render/detail.ts";
import { swaying } from "../../render/motion.ts";
import { type JungleAssets, shapeOf } from "./assets.ts";
import { glowLight, withGlow } from "./glow.ts";
import { type Influence, SQUARE } from "./influence.ts";

const MOSS_TILE = 1.5;
const LITTER_TILE = 1.5;
type Vec2 = THREE.Node<"vec2">;
type Vec3 = THREE.Node<"vec3">;
type Float = THREE.Node<"float">;
type Bool = THREE.Node<"bool">;

interface Layer {
  color: Vec3;
  slope: Vec3;
  height: Float;
  occlusion: Float;
}

const tilted = (relief: Vec3): Vec3 =>
  vec3(relief.x.mul(2).sub(1), 0, relief.y.mul(2).sub(1).negate());

const surfaceOf = (name: string) => ({
  slope: property("vec3", `${name}Slope`),
  occlusion: property("float", `${name}Occlusion`),
  roughness: property("float", `${name}Roughness`),
});

function carpet(
  assets: JungleAssets,
  kind: "moss" | "litter",
  xz: Vec2,
  size: number,
  needed: Bool,
): Layer {
  const { maps } = assets;
  const straight = xz.div(size).toVar();
  const turned = vec2(xz.x.mul(0.83).sub(xz.y.mul(0.56)), xz.x.mul(0.56).add(xz.y.mul(0.83)))
    .div(size * 1.27)
    .add(0.37)
    .toVar();
  const spreads = [spreadOf(straight), spreadOf(turned)] as const;
  const pick = smoothstep(-0.18, 0.18, mx_noise_float(xz.mul(0.7).add(9.1)).toVertexStage());
  const color = vec3(0).toVar();
  const relief = vec3(0).toVar();
  const occlusion = float(0).toVar();
  const lay = (at: Vec2, spread: Spread, share: Float) => {
    If(needed.and(share.greaterThan(0.01)), () => {
      color.addAssign(detailWithin(maps[`${kind}_albedo`], at, spread).rgb.mul(share));
      relief.addAssign(detailWithin(maps[`${kind}_relief`], at, spread).rgb.mul(share));
      const shade = detailWithin(maps.carpet_occlusion, at, spread);
      occlusion.addAssign((kind === "moss" ? shade.r : shade.g).mul(share));
    });
  };
  lay(straight, spreads[0], pick.oneMinus().toVar());
  lay(turned, spreads[1], pick.toVar());
  return { color, slope: tilted(relief), height: relief.z, occlusion };
}

const draped = (p: Vec3, facing: Vec3): Vec2 => p.xz.sub(facing.xz.mul(p.y));

function climate(influence: Influence, xz: Vec2) {
  const outcast = influence.outcast(xz).toVertexStage();
  const soot = mx_noise_float(xz.mul(2.1)).add(mx_noise_float(xz.mul(9)).mul(0.4));
  return {
    outcast,
    ash: smoothstep(0.12, 0.5, soot.toVertexStage()).mul(outcast),
    press: influence.press(xz).toVar(),
  };
}

type Climate = ReturnType<typeof climate>;

function mossPaint({ outcast, ash, press }: Climate, moss: Vec3, wildness: Vec3): Vec3 {
  const lush = moss.mul(vec3(0.95, 0.86, 0.72)).mul(wildness);
  const grey = dot(moss, vec3(0.3, 0.55, 0.15));
  const withered = mix(vec3(grey), moss, 0.3)
    .mul(vec3(0.92, 0.76, 0.58))
    .mul(0.5);
  return mix(mix(lush, withered, outcast), vec3(0.2, 0.19, 0.18), ash.mul(0.55)).mul(
    press.mul(0.6).oneMinus(),
  );
}

const litterPaint = ({ outcast }: Climate, litter: Vec3): Vec3 =>
  litter.mul(mix(vec3(1.05), vec3(0.5, 0.45, 0.46), outcast));

export function createField(assets: JungleAssets, influence: Influence): THREE.Mesh {
  const { maps } = assets;
  const surface = surfaceOf("field");
  const sheen = property("vec3", "fieldSheen");
  const light = property("vec3", "fieldLight");
  const masks = texture(maps.field_masks, influence.fieldUv(positionLocal.xz)).rgb;

  const material = new THREE.MeshPhysicalNodeMaterial();
  material.colorNode = Fn(() => {
    const xz = positionLocal.xz.toVar();
    const facing = normalLocal.toVar();
    const at = influence.fieldUv(xz);
    const albedo = detail(maps.field_albedo, at).rgb.toVar();
    const baked = detail(maps.field_surface, at).rgb.toVar();
    const covers = masks.toVar();
    const packed = detail(maps.field_normal, at).rgb.mul(2).sub(1).toVar();
    const shape = vec3(packed.x, packed.z, packed.y.negate());
    const air = climate(influence, xz);

    const weave = draped(positionLocal, facing).toVar();
    const moss = carpet(assets, "moss", weave, MOSS_TILE, covers.g.greaterThan(0.02));
    const mossy = smoothstep(0.32, 0.68, covers.g.add(moss.height.sub(0.5).mul(0.7))).toVar();
    const leaves = covers.b.sub(mossy.mul(0.4)).toVar();
    const litter = carpet(assets, "litter", weave.add(4.3), LITTER_TILE, leaves.greaterThan(0.02));
    const leafy = smoothstep(0.3, 0.6, leaves.add(litter.height.sub(0.5).mul(0.6))).toVar();
    const grown = max(mossy, leafy).toVar();

    const stoneTone = mix(vec3(0.9, 0.95, 0.98), vec3(0.56, 0.55, 0.56), air.outcast.mul(0.7));
    const steep = smoothstep(0.82, 0.5, facing.y)
      .mul(smoothstep(-0.16, -0.02, positionLocal.y))
      .toVar();
    const across = facing.x.abs().greaterThan(facing.z.abs()).select(positionLocal.z, xz.x);
    const flat = xz.div(0.9).toVar();
    const side = vec2(across, positionLocal.y.mul(1.3)).div(1.6).toVar();
    const flatSpread = spreadOf(flat);
    const sideSpread = spreadOf(side);
    const wetline = smoothstep(-0.075, 0.03, positionLocal.y).mul(0.62).add(0.38);
    const bare = vec3(0).toVar();
    If(mossy.lessThan(0.99).and(leafy.lessThan(0.99)), () => {
      const grain = detailWithin(maps.rock_albedo, flat, flatSpread).r.mul(0.5).add(0.78);
      bare.assign(albedo.pow(1.18).mul(grain).mul(1.08));
      If(steep.greaterThan(0.01), () => {
        const face = detailWithin(maps.rock_albedo, side, sideSpread).rgb.mul(1.15);
        bare.assign(mix(bare, face, steep));
      });
      bare.mulAssign(stoneTone.mul(0.86).mul(wetline));
    });

    const macro = albedo.div(vec3(0.3, 0.36, 0.1)).clamp(0.35, 1.7);
    const green = mossPaint(air, moss.color, macro).toVar();

    light.assign(vec3(0));
    const stain = vec3(1).toVar();
    const open = influence.glow(xz).toVar();
    const chosen = influence.chosen(xz).toVar();
    const glow = max(open, chosen).toVar();
    If(glow.greaterThan(0.004), () => {
      const square = xz.div(SQUARE).fract().sub(0.5).abs();
      const halo = smoothstep(0.2, 0.46, max(square.x, square.y));
      const golden = chosen.mul(2).div(chosen.mul(2).add(open).max(0.001)).toVar();
      const breath = influence.time.mul(2.1).sin().mul(0.16).add(0.84);
      const tips = smoothstep(0.42, 0.8, mix(baked.r.mul(0.62), moss.height, mossy));
      const filaments = smoothstep(
        0.1,
        0,
        mx_noise_float(xz.mul(5.5))
          .add(mx_noise_float(xz.mul(13)).mul(0.35))
          .abs(),
      );
      light.assign(
        mix(
          mix(vec3(1.5, 2.2, 0.5), vec3(3.4, 0.62, 0.16), influence.prey(xz)),
          vec3(3.4, 1.95, 0.5),
          golden,
        )
          .mul(glow)
          .mul(halo.mul(0.9).add(golden.mul(-0.08).add(0.1)))
          .mul(tips.mul(0.55).add(filaments.mul(0.8)).add(0.16))
          .mul(mix(float(0.42), float(1), grown))
          .mul(breath)
          .mul(smoothstep(-0.08, 0.02, positionLocal.y)),
      );
      stain.assign(
        mix(
          vec3(1),
          mix(
            mix(vec3(0.42, 0.72, 0.16), vec3(0.95, 0.3, 0.14), influence.prey(xz)),
            vec3(1.1, 0.8, 0.34),
            golden,
          ),
          glow.mul(halo.mul(0.7).add(0.25)).mul(grown.oneMinus()),
        ),
      );
    });

    const slope = moss.slope
      .mul(mossy.mul(0.85))
      .add(litter.slope.mul(leafy.mul(0.9)))
      .mul(air.press.mul(0.6).oneMinus());
    surface.slope.assign(shape.mul(vec3(1.45, 1, 1.45)).add(slope));
    const tuft = mix(mix(float(1), moss.occlusion, mossy), litter.occlusion, leafy);
    surface.occlusion.assign(baked.r.mul(tuft));
    surface.roughness.assign(
      mix(baked.g, float(0.86), grown).sub(leafy.mul(steep.oneMinus()).mul(0.14)),
    );
    const blood = influence.blood(xz).toVar();
    const pooled = float(0).toVar();
    If(blood.greaterThan(0.02), () => {
      const ragged = mx_noise_float(xz.mul(21))
        .mul(0.3)
        .add(mx_noise_float(xz.mul(58)).mul(0.16));
      const soaked = mix(float(0), moss.height.sub(0.5).mul(-0.5), mossy);
      pooled.assign(smoothstep(0.24, 0.5, blood.add(ragged.mul(blood.min(1))).add(soaked)));
    });
    surface.roughness.assign(
      mix(surface.roughness, mix(float(0.36), float(0.68), grown), pooled.mul(0.9)),
    );
    sheen.assign(green.mul(mossy).mul(0.55).mul(pooled.oneMinus()));
    const painted = mix(mix(bare.mul(stain), green, mossy), litterPaint(air, litter.color), leafy);
    const texel = dot(painted, vec3(0.3, 0.55, 0.15))
      .mul(2.6)
      .add(0.25)
      .min(1.3);
    const red = vec3(0.07, 0.0022, 0.0016).mul(blood.min(1.4).mul(-0.4).add(1.05)).mul(texel);
    const soak = float(1).toVar();
    If(influence.sky.wet.greaterThan(0.01), () => {
      const low = mx_noise_float(xz.mul(1.4)).add(mx_noise_float(xz.mul(4.3)).mul(0.45));
      const puddle = smoothstep(0.02, 0.3, low).mul(steep.oneMinus()).mul(grown.oneMinus());
      const film = puddle.mul(influence.sky.wet).toVar();
      surface.roughness.mulAssign(mix(1, mix(0.62, 0.16, puddle), influence.sky.wet));
      const patter = influence.patter(xz).mul(0.5);
      surface.slope.assign(mix(surface.slope, vec3(patter.x, 1, patter.y), film.mul(0.8)));
      soak.assign(mix(1, mix(0.74, 0.55, puddle), influence.sky.wet));
    });
    return mix(painted, red, pooled.mul(0.95)).mul(soak);
  })();
  material.normalNode = transformNormalToView(normalize(surface.slope));
  material.aoNode = surface.occlusion;
  material.roughnessNode = surface.roughness;
  material.metalnessNode = float(0);
  material.sheenNode = sheen;
  material.sheenRoughnessNode = float(0.55);
  material.emissiveNode = light;
  material.positionNode = swaying(
    positionLocal.sub(
      vec3(0, influence.press(positionLocal.xz).mul(masks.g.add(masks.b)).mul(0.075), 0),
    ),
  );
  material.shadowSide = THREE.DoubleSide;
  const mesh = new THREE.Mesh(shapeOf(assets, "field"), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

interface Wrapping {
  p: Vec3;
  share: Vec3;
  dx: Vec3;
  dy: Vec3;
}

function wrapping(p: Vec3, facing: Vec3): Wrapping {
  const dx = dFdx(p).toVar();
  const dy = dFdy(p).toVar();
  const flat = normalize(cross(dx, dy)).abs();
  const weight = pow(facing.abs().add(0.05), vec3(5))
    .mul(smoothstep(vec3(0.12), vec3(0.42), flat))
    .toVar();
  const share = weight.div(weight.x.add(weight.y).add(weight.z));
  const kept = share.sub(0.05).max(0).toVar();
  return {
    p,
    share: kept.div(kept.x.add(kept.y).add(kept.z)).toVar(),
    dx,
    dy,
  };
}

function wrapped(
  assets: JungleAssets,
  kind: "moss" | "litter" | "clay" | "rock",
  size: number,
  { p, share, dx, dy }: Wrapping,
  needed: Bool,
): Layer {
  const albedo = assets.maps[`${kind}_albedo`];
  const relief = assets.maps[`${kind}_relief`];
  const color = vec3(0).toVar();
  const slope = vec3(0).toVar();
  const height = float(0).toVar();
  const lay = (flat: (v: Vec3) => Vec2, part: Float, tilt: (x: Float, y: Float) => Vec3) => {
    If(needed.and(part.greaterThan(0)), () => {
      const at = flat(p).div(size).add(0.41);
      const spread = { x: sharpened(flat(dx).div(size)), y: sharpened(flat(dy).div(size)) };
      const bumps = detailWithin(relief, at, spread).rgb.toVar();
      color.addAssign(detailWithin(albedo, at, spread).rgb.mul(part));
      slope.addAssign(tilt(bumps.x.mul(2).sub(1), bumps.y.mul(2).sub(1)).mul(part));
      height.addAssign(bumps.z.mul(part));
    });
  };
  lay(
    (v) => vec2(v.z, v.y.negate()),
    share.x,
    (x, y) => vec3(0, y, x),
  );
  lay(
    (v) => v.xz,
    share.y,
    (x, y) => vec3(x, 0, y.negate()),
  );
  lay(
    (v) => vec2(v.x, v.y.negate()),
    share.z,
    (x, y) => vec3(x, y, 0),
  );
  return {
    color,
    slope,
    height,
    occlusion: smoothstep(0.05, 0.6, height).mul(0.55).add(0.45),
  };
}

export function createIsland(assets: JungleAssets, influence: Influence): THREE.Group {
  const surface = surfaceOf("island");
  const light = property("vec3", "islandLight");
  const glow = glowLight(influence);

  const material = new THREE.MeshStandardNodeMaterial();
  material.colorNode = Fn(() => {
    const p = positionLocal.toVar();
    const facing = normalLocal.toVar();
    const layer = attribute<"vec4">("color", "vec4").toVar();
    const xz = p.xz;
    const frame = wrapping(p, facing);
    const air = climate(influence, positionLocal.xz);
    const stony = smoothstep(0.3, 0.7, layer.y).toVar();
    const buried = smoothstep(
      0.25,
      0.75,
      layer.x
        .add(layer.y)
        .add(facing.y.oneMinus().mul(0.25))
        .add(air.outcast.mul(smoothstep(0.85, 0.45, facing.y)).mul(0.9)),
    ).toVar();
    const depth = smoothstep(-1, -7.5, p.y);
    const wet = layer.z.mul(buried);
    const lumps = mx_noise_float(positionLocal.mul(1.6)).toVertexStage();
    const cling = smoothstep(0.35, 0.75, facing.y.add(lumps.mul(0.35)))
      .mul(stony)
      .mul(depth.oneMinus())
      .mul(0.9)
      .toVar();
    const open = buried.lessThan(0.99);

    const moss = wrapped(assets, "moss", MOSS_TILE, frame, open.or(cling.greaterThan(0.01)));
    const masks = texture(assets.maps.field_masks, influence.fieldUv(xz.clamp(-8.95, 8.95))).rgb;
    const ragged = mx_noise_float(positionLocal.xz.mul(1.3)).add(
      mx_noise_float(positionLocal.xz.mul(4.7)).mul(0.4),
    );
    const wild = smoothstep(-0.15, 0.4, ragged.toVertexStage());
    const far = smoothstep(9, 9.8, max(xz.x.abs(), xz.y.abs()));
    const mossShare = mix(masks.g, wild.oneMinus(), far);
    const mossy = smoothstep(0.32, 0.68, mossShare.add(moss.height.sub(0.5).mul(0.7))).toVar();
    const litter = wrapped(assets, "litter", LITTER_TILE, frame, open.and(mossy.lessThan(0.99)));
    const top = mix(
      litterPaint(air, litter.color),
      mossPaint(air, moss.color, vec3(0.9, 0.95, 0.85)),
      mossy,
    );
    const topSlope = mix(litter.slope, moss.slope, mossy);

    const inside = buried.greaterThan(0.01);
    const clay = wrapped(assets, "clay", 1.7, frame, inside.and(stony.lessThan(0.99)));
    const rock = wrapped(assets, "rock", 2.6, frame, inside.and(stony.greaterThan(0.01)));
    const cliff = vec3(0).toVar();
    If(inside, () => {
      const kind = uv().x;
      const stone = mix(
        mix(vec3(0.24, 0.29, 0.36), vec3(0.62, 0.3, 0.17), smoothstep(0.22, 0.3, kind)),
        mix(vec3(1.15, 1.06, 0.9), vec3(0.72, 0.5, 0.26), smoothstep(0.76, 0.84, kind)),
        smoothstep(0.48, 0.55, kind),
      );
      const banding = mx_noise_float(vec3(p.x.mul(0.5), p.y.mul(9), p.z.mul(0.5)))
        .mul(0.22)
        .add(1);
      const body = mix(
        mix(clay.color.mul(0.85), clay.color.min(0.11), air.outcast),
        stone.mul(dot(rock.color, vec3(0.45, 0.4, 0.15)).mul(1.25)).mul(banding),
        stony,
      );
      const damp = body.mul(wet.mul(0.5).oneMinus()).mul(depth.mul(0.25).oneMinus());
      cliff.assign(mix(damp, moss.color.mul(vec3(0.55, 0.55, 0.45)), cling));
    });

    const slope = mix(
      mix(clay.slope, rock.slope, stony).mul(1.1),
      topSlope.mul(0.85),
      buried.oneMinus(),
    );
    surface.slope.assign(facing.add(slope));
    surface.occlusion.assign(layer.w.mul(mix(moss.occlusion, float(1), buried)));
    surface.roughness.assign(
      mix(float(0.82), mix(clay.height, rock.height, stony).sub(wet.mul(0.26)), buried),
    );
    const painted = mix(top, cliff, buried).toVar();
    light.assign(painted.mul(glow));
    return painted;
  })();
  material.emissiveNode = light;
  material.normalNode = transformNormalToView(normalize(surface.slope));
  material.aoNode = surface.occlusion;
  material.roughnessNode = surface.roughness.mul(influence.sky.wet.mul(-0.4).add(1));
  material.metalnessNode = float(0);
  const part = (name: string) =>
    new THREE.Mesh(withGlow(shapeOf(assets, name), assets.glowSpots), material);
  const crust = part("island");
  const underside = part("underside");
  crust.castShadow = true;
  crust.receiveShadow = underside.receiveShadow = true;
  return new THREE.Group().add(crust, underside);
}

export function createWood(assets: JungleAssets, influence: Influence): THREE.Group {
  const { maps } = assets;
  const layer = attribute<"vec4">("color", "vec4");
  const relief = detail(maps.bark_relief, uv()).rgb;
  const surface = surfaceOf("wood");
  const covered = property("float", "woodCover");
  const light = property("vec3", "woodLight");
  const glow = glowLight(influence);

  const material = new THREE.MeshStandardNodeMaterial();
  material.colorNode = Fn(() => {
    const p = positionLocal.toVar();
    const facing = normalLocal.toVar();
    const frame = wrapping(p, facing);
    const outcast = influence.outcast(positionLocal.xz.clamp(-7.9, 7.9)).toVertexStage();
    const bark = detail(maps.bark_albedo, uv()).rgb.toVar();
    const torn = smoothstep(0.8, 0.95, layer.y).toVar();
    If(torn.greaterThan(0.01), () => {
      const splinters = mx_noise_float(vec3(uv().x.mul(34), uv().y.mul(2.6), 3))
        .mul(0.5)
        .add(mx_noise_float(vec3(uv().x.mul(90), uv().y.mul(5), 7)).mul(0.35))
        .add(0.5)
        .clamp(0, 1);
      bark.assign(
        mix(bark, mix(vec3(0.055, 0.03, 0.016), vec3(0.36, 0.235, 0.13), splinters), torn),
      );
    });
    const patch = mx_noise_float(p.mul(2.3)).add(mx_noise_float(p.mul(7)).mul(0.4));
    const cover = smoothstep(0.25, 0.7, facing.y.add(patch.mul(0.55)).sub(outcast.mul(0.55)))
      .mul(smoothstep(-0.9, -0.1, p.y))
      .mul(smoothstep(0.35, 0.8, layer.z))
      .toVar();
    const moss = wrapped(assets, "moss", 1.1, frame, cover.greaterThan(0.01));
    const bleached = mix(
      bark.mul(vec3(0.92, 0.84, 0.74)),
      vec3(dot(bark, vec3(0.33))).mul(vec3(0.92, 0.86, 0.8)),
      outcast,
    ).toVar();
    const deep = smoothstep(-0.5, -6, p.y).mul(0.5).oneMinus();
    covered.assign(cover);
    surface.slope.assign(facing.add(moss.slope));
    surface.occlusion.assign(mix(float(1), moss.occlusion, cover));
    surface.roughness.assign(mix(relief.z.sub(0.12), float(0.88), cover));
    light.assign(bleached.mul(glow));
    return mix(bleached, moss.color.mul(vec3(0.85, 0.8, 0.65)), cover)
      .mul(layer.z.clamp(0.1, 1.1))
      .mul(deep)
      .mul(influence.sky.wet.mul(-0.28).add(1));
  })();
  const across = relief.xy.mul(2).sub(1);
  const grain = normalMap(
    vec3(relief.xy, across.dot(across).oneMinus().max(0.05).sqrt().mul(0.5).add(0.5)),
    vec2(1.1),
  );
  material.normalNode = normalize(
    mix(grain, transformNormalToView(normalize(surface.slope)), covered),
  );
  material.aoNode = surface.occlusion;
  material.roughnessNode = surface.roughness.mul(influence.sky.wet.mul(-0.4).add(1));
  material.metalnessNode = float(0);
  material.emissiveNode = light;
  const sway = influence.time.mul(0.7).add(layer.w.mul(6.28)).sin().mul(layer.x).mul(0.12);
  material.positionNode = swaying(positionLocal.add(vec3(sway, 0, sway.mul(0.6))));
  const group = new THREE.Group();
  for (const name of ["timber", "hanging", "creepers"]) {
    const mesh = new THREE.Mesh(withGlow(shapeOf(assets, name), assets.glowSpots), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export function createBones(assets: JungleAssets): THREE.Mesh {
  const paint = attribute<"vec4">("color", "vec4").rgb;
  const { x, y, z } = positionLocal;
  const grain = detail(assets.maps.rock_albedo, vec2(x.add(z), y.sub(z)).mul(1.9)).r;
  const material = new THREE.MeshStandardNodeMaterial();
  material.colorNode = paint.mul(grain.mul(0.9).add(0.5));
  material.roughnessNode = float(0.72);
  const mesh = new THREE.Mesh(shapeOf(assets, "bones"), material);
  const spot = assets.boneSpots[0];
  if (!spot) throw new Error("placements.json has no spot for the bones");
  mesh.position.set(spot[0], spot[1] - 0.04, spot[2]);
  mesh.rotation.y = 0.12;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
