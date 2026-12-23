import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  Loop,
  float,
  hash,
  ivec2,
  length,
  max,
  mx_noise_float,
  smoothstep,
  texture,
  textureLoad,
  uniform,
  uniformArray,
  uv,
  vec2,
  vec4,
} from "three/tsl";
import { SPAN } from "./assets.ts";
import { DRYING } from "./runoff.ts";
import type { Sky } from "./weather.ts";

export const SQUARE = 2;
const PRESS_SIZE = 512;
const STAMPS = 12;
const RIPPLES = 12;
const DROPS = 16;
const DRY_EVERY = 2;
const WASHING = 0.05;
const PATTER = [
  { scale: 2.3, pace: 1.5, shift: 0 },
  { scale: 3.1, pace: 1.9, shift: 0.37 },
];
const POSITIVE = 64;
const OVERCAST = 0.86;

type Shared = THREE.UniformNode<"float", number>;

export interface Influence {
  sky: Record<Exclude<keyof Sky, "thunder"> | "sunshine", Shared>;
  time: THREE.UniformNode<"float", number>;
  sun: THREE.Vector3;
  fieldUv: (xz: THREE.Node<"vec2">) => THREE.Node<"vec2">;
  outcast: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  glow: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  glowSoft: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  prey: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  chosen: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  press: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  blood: (xz: THREE.Node<"vec2">) => THREE.Node<"float">;
  ripple: (xz: THREE.Node<"vec2">) => THREE.Node<"vec2">;
  patter: (xz: THREE.Node<"vec2">) => THREE.Node<"vec2">;
  setControl: (control: ArrayLike<number>) => void;
  setGlow: (squares: Iterable<number>, prey?: Iterable<number>) => void;
  setChosen: (squares: Iterable<number>) => void;
  isGlowing: () => boolean;
  stamp: (x: number, z: number, radius: number, depth: number) => void;
  bleed: (x: number, z: number, radius: number, depth: number) => void;
  splash: (x: number, z: number, strength: number) => void;
  setSky: (sky: Readonly<Sky>) => void;
  update: (renderer: THREE.WebGPURenderer, dt: number) => void;
}

export function createInfluence(sun: THREE.Vector3): Influence {
  const time = uniform(0);
  const sky = {
    cloud: uniform(0),
    rain: uniform(0),
    wet: uniform(0),
    mist: uniform(0),
    flash: uniform(0),
    sunshine: uniform(1),
  };
  const squares = new Float32Array(64 * 4);
  const control = new Float32Array(64);
  const glowing = new Float32Array(64);
  const hunted = new Float32Array(64);
  const picked = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    const row = Math.floor(i / 8);
    control[i] = 1 - row / 3.5;
    squares[i * 4] = control[i] ?? 0;
  }
  const squareMap = new THREE.DataTexture(squares, 8, 8, THREE.RGBAFormat, THREE.FloatType);
  squareMap.magFilter = squareMap.minFilter = THREE.LinearFilter;
  squareMap.needsUpdate = true;
  const targets = [0, 1].map(() => {
    const target = new THREE.RenderTarget(PRESS_SIZE, PRESS_SIZE, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
    });
    target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;
    return target;
  }) as [THREE.RenderTarget, THREE.RenderTarget];
  const stamps = Array.from({ length: STAMPS }, () => new THREE.Vector4(0, 0, 1, 0));
  const stampNodes = uniformArray<"vec4">(stamps);
  const drops = Array.from({ length: DROPS }, () => new THREE.Vector4(0, 0, 1, 0));
  const dropNodes = uniformArray<"vec4">(drops);
  const waiting: [number, number, number, number][] = [];
  const fade = uniform(1);
  const dry = uniform(1);
  const previous = texture(targets[0].texture);
  const current = texture(targets[1].texture);
  const pressMaterial = new THREE.NodeMaterial();
  pressMaterial.fragmentNode = Fn(() => {
    const at = uv();
    const world = at.sub(0.5).mul(SPAN);
    const value = previous.sample(at).r.mul(fade).toVar();
    Loop(STAMPS, ({ i }) => {
      const stamp = stampNodes.element(i);
      const reach = length(world.sub(stamp.xy)).div(stamp.z);
      const dent = smoothstep(1.05, 0.55, reach).mul(stamp.w);
      value.assign(max(value, dent));
    });
    const blood = previous.sample(at).g.mul(dry).toVar();
    Loop(DROPS, ({ i }) => {
      const drop = dropNodes.element(i);
      const reach = length(world.sub(drop.xy)).div(drop.z);
      blood.addAssign(smoothstep(1, 0.2, reach).mul(drop.w));
    });
    return vec4(value, blood.min(1.6), 0, 1);
  })();
  const quad = new THREE.QuadMesh(pressMaterial);
  let brightest = 0;
  let drying = 0;
  let stampCount = 0;
  let writeIndex = 1;

  const ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  const rippleNodes = uniformArray<"vec4">(ripples);
  let nextRipple = 0;

  const fieldUv = (xz: THREE.Node<"vec2">) => xz.div(SPAN).add(0.5);
  const squareUv = (xz: THREE.Node<"vec2">) => xz.div(SQUARE * 8).add(0.5);
  const cellAt = (xz: THREE.Node<"vec2">) => ivec2(squareUv(xz).mul(8).floor().clamp(0, 7));
  const within = (xz: THREE.Node<"vec2">) => smoothstep(8.02, 7.98, max(xz.x.abs(), xz.y.abs()));

  return {
    time,
    sky,
    sun,
    fieldUv,
    outcast: (xz) => {
      const value = texture(squareMap, squareUv(xz)).r;
      const ragged = mx_noise_float(xz.mul(0.9))
        .mul(0.55)
        .add(mx_noise_float(xz.mul(3.1)).mul(0.25));
      return smoothstep(-0.35, 0.45, value.add(ragged));
    },
    glow: (xz) => textureLoad(squareMap, cellAt(xz)).g.mul(within(xz)),
    glowSoft: (xz) => texture(squareMap, squareUv(xz)).g,
    prey: (xz) => textureLoad(squareMap, cellAt(xz)).b,
    chosen: (xz) => textureLoad(squareMap, cellAt(xz)).a.mul(within(xz)),
    press: (xz) => {
      const spot = fieldUv(xz);
      return current.sample(vec2(spot.x, spot.y)).level(float(0)).r;
    },
    blood: (xz) => current.sample(fieldUv(xz)).level(float(0)).g,
    ripple: Fn(([xz]: [THREE.Node<"vec2">]) => {
      const push = vec2(0).toVar();
      Loop(RIPPLES, ({ i }) => {
        const drop = rippleNodes.element(i);
        const age = time.sub(drop.z);
        const away = xz.sub(drop.xy);
        const reach = length(away).max(0.001);
        const front = reach.sub(age.mul(1.5));
        const wave = front.mul(26).sin().mul(front.mul(front).mul(-28).exp());
        const alive = smoothstep(float(3.2), float(0), age).mul(
          age.greaterThan(0).select(float(1), float(0)),
        );
        push.addAssign(away.div(reach).mul(wave).mul(alive).mul(drop.w));
      });
      return push;
    }),
    patter: Fn(([xz]: [THREE.Node<"vec2">]) => {
      const push = vec2(0).toVar();
      If(sky.rain.greaterThan(0.004), () => {
        for (const { scale, pace, shift } of PATTER) {
          const place = xz.mul(scale).add(shift);
          const cell = place.floor().add(POSITIVE);
          const own = hash(cell.x.add(cell.y.mul(POSITIVE * 2)).add(shift * 900));
          const beat = time.mul(pace).add(own.mul(19));
          const turn = beat.floor().mul(0.37).add(own);
          const middle = vec2(turn.mul(43).fract(), turn.mul(71).fract()).mul(0.4).add(0.3);
          const away = place.fract().sub(middle);
          const reach = length(away).max(0.001);
          const age = beat.fract();
          const front = reach.sub(age.mul(0.34));
          const wave = front.mul(48).sin().mul(front.mul(front).mul(-420).exp());
          const falls = turn.mul(97).fract().lessThan(sky.rain).select(1, 0);
          push.addAssign(away.div(reach).mul(wave).mul(age.oneMinus()).mul(falls));
        }
      });
      return push;
    }),
    setControl: (values) => {
      for (let i = 0; i < 64; i++) control[i] = values[i] ?? 0;
    },
    setGlow: (chosen, prey = []) => {
      glowing.fill(0);
      for (const square of chosen) {
        glowing[square] = 1;
        hunted[square] = 0;
      }
      for (const square of prey) hunted[square] = 1;
    },
    setChosen: (chosen) => {
      picked.fill(0);
      for (const square of chosen) picked[square] = 1;
    },
    isGlowing: () => brightest > 0.01,
    stamp: (x, z, radius, depth) => {
      if (stampCount >= STAMPS) return;
      stamps[stampCount]?.set(x, z, radius, depth);
      stampCount += 1;
    },
    bleed: (x, z, radius, depth) => {
      if (waiting.length < 200) waiting.push([x, z, radius, depth]);
    },
    splash: (x, z, strength) => {
      ripples[nextRipple]?.set(x, z, time.value, strength);
      nextRipple = (nextRipple + 1) % RIPPLES;
    },
    setSky: (now) => {
      for (const key of ["cloud", "rain", "wet", "mist", "flash"] as const)
        sky[key].value = now[key];
      sky.sunshine.value = 1 - OVERCAST * now.cloud;
    },
    update: (renderer, dt) => {
      time.value += dt;
      const settle = 1 - Math.exp(-dt * 0.35);
      const flare = 1 - Math.exp(-dt * 6);
      const quick = 1 - Math.exp(-dt * 16);
      brightest = 0;
      for (let i = 0; i < 64; i++) {
        const base = i * 4;
        squares[base] = (squares[base] ?? 0) + ((control[i] ?? 0) - (squares[base] ?? 0)) * settle;
        squares[base + 1] =
          (squares[base + 1] ?? 0) + ((glowing[i] ?? 0) - (squares[base + 1] ?? 0)) * flare;
        squares[base + 2] = hunted[i] ?? 0;
        squares[base + 3] =
          (squares[base + 3] ?? 0) + ((picked[i] ?? 0) - (squares[base + 3] ?? 0)) * quick;
        brightest = Math.max(brightest, squares[base + 1] ?? 0);
      }
      squareMap.needsUpdate = true;
      const read = targets[1 - writeIndex] ?? targets[0];
      const write = targets[writeIndex] ?? targets[1];
      previous.value = read.texture;
      fade.value = Math.exp(-dt * 0.16);
      drying += dt;
      dry.value = drying < DRY_EVERY ? 1 : Math.exp(-drying * (DRYING + WASHING * sky.rain.value));
      if (drying >= DRY_EVERY) drying = 0;
      for (const drop of drops) {
        const next = waiting.shift();
        if (next) drop.set(...next);
        else drop.w = 0;
      }
      const bound = renderer.getRenderTarget();
      renderer.setRenderTarget(write);
      quad.render(renderer);
      renderer.setRenderTarget(bound);
      current.value = write.texture;
      writeIndex = 1 - writeIndex;
      for (const stamp of stamps) stamp.w = 0;
      stampCount = 0;
    },
  };
}
