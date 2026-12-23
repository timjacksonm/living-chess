import * as THREE from "three/webgpu";
import { ease } from "../animals/blend.ts";
import { looped } from "./loop.ts";
import type { Skies } from "../render/contracts.ts";
import type { Ears, Noise, Spot } from "./noises.ts";

type Clips = Record<Noise, readonly (readonly [start: number, long: number])[]>;

export interface Sound extends Ears {
  setMuted: (muted: boolean) => void;
  listen: (camera: THREE.Camera, skies: Skies) => void;
}

interface Studio {
  context: AudioContext;
  master: GainNode;
  stage: AudioNode;
  voices: AudioBuffer;
  clips: Clips;
  day: GainNode;
  night: GainNode;
  rain: GainNode;
}

const LOUD = 0.7;
const LIVELY = 1.7;
const CROWD = 26;
const PATIENCE = 14;
const APART: Partial<Record<Noise, number>> = {
  step_soft: 0.045,
  step_hoof: 0.05,
  step_heavy: 0.17,
  fall: 0.2,
  bite: 0.12,
};
const DAY = 0.19;
const NIGHT = 0.21;
const STREAM = 0.5;
const RAIN = 0.26;
const HUSHED = 0.65;
const FADING = 0.4;
const THUNDER = { far: 30, high: 22, loud: 1.7 };
const BLEND = 3;
const NEAR = 9;
const EARSHOT = 26;

function clearing(context: AudioContext): AudioBuffer {
  const long = Math.round(1.1 * context.sampleRate);
  const buffer = context.createBuffer(2, long, context.sampleRate);
  for (const channel of [0, 1]) {
    const pcm = buffer.getChannelData(channel);
    let last = 0;
    for (let i = 0; i < long; i++) {
      last += (Math.random() * 2 - 1 - last) * 0.35;
      pcm[i] = last * (1 - i / long) ** 3.2;
    }
  }
  return buffer;
}

export function createSound(base: string, waterfall: Spot, startsMuted: boolean): Sound {
  const load = async (name: string) => {
    const response = await fetch(`${base}${name}`);
    if (!response.ok) throw new Error(`${name}: ${String(response.status)}`);
    return response;
  };
  const files = Promise.all([
    load("voices.json").then((response) => response.json() as Promise<Clips>),
    ...["voices", "jungle", "canopy", "stream", "rain"].map((name) =>
      load(`${name}.mp3`).then((response) => response.arrayBuffer()),
    ),
  ] as const);
  files.catch(() => undefined);

  let context: AudioContext | null = null;
  let studio: Studio | null = null;
  let muted = startsMuted;
  let playing = 0;
  let resting = 0;
  const latest = new Map<Noise, { at: number; clip: number }>();

  const place = (from: AudioContext, { x, y, z }: Spot, near: number, fades: number) =>
    new PannerNode(from, {
      panningModel: "equalpower",
      distanceModel: "inverse",
      refDistance: near,
      rolloffFactor: fades,
      positionX: x,
      positionY: y,
      positionZ: z,
    });

  const build = async (from: AudioContext) => {
    const [clips, ...raw] = await files;
    const [voices, jungle, canopy, stream, shower] = await Promise.all(
      raw.map((file) => from.decodeAudioData(file)),
    );
    if (!voices || !jungle || !canopy || !stream || !shower) return;
    const master = new GainNode(from, { gain: 0 });
    master
      .connect(
        new DynamicsCompressorNode(from, { threshold: -16, knee: 8, ratio: 14, attack: 0.002 }),
      )
      .connect(from.destination);
    const stage = new GainNode(from, { gain: LIVELY });
    stage.connect(master);
    const echo = new ConvolverNode(from, { buffer: clearing(from) });
    stage.connect(new GainNode(from, { gain: 0.32 })).connect(echo);
    echo.connect(master);
    const bed = (buffer: AudioBuffer, into: AudioNode) => {
      const pcm = looped(buffer.getChannelData(0), Math.round(BLEND * buffer.sampleRate));
      const loop = from.createBuffer(1, pcm.length, buffer.sampleRate);
      loop.copyToChannel(pcm, 0);
      const source = new AudioBufferSourceNode(from, { buffer: loop, loop: true });
      source.connect(into);
      source.start(0, Math.random() * loop.duration);
    };
    const day = new GainNode(from, { gain: DAY });
    const night = new GainNode(from, { gain: 0 });
    day.connect(master);
    night.connect(master);
    const rain = new GainNode(from, { gain: 0 });
    rain.connect(master);
    const fall = place(from, waterfall, 4, 1.3);
    fall.connect(new GainNode(from, { gain: STREAM })).connect(master);
    bed(jungle, day);
    bed(canopy, night);
    bed(stream, fall);
    bed(shower, rain);
    studio = { context: from, master, stage, voices, clips, day, night, rain };
    settle();
  };

  const settle = () => {
    if (!context) return;
    const wanted = !muted && !document.hidden;
    window.clearTimeout(resting);
    studio?.master.gain.setTargetAtTime(
      wanted ? LOUD : 0,
      context.currentTime,
      wanted ? 0.5 : 0.05,
    );
    if (wanted) void context.resume();
    else resting = window.setTimeout(() => void context?.suspend(), 400);
  };

  const wake = () => {
    if (muted) return;
    if (context) {
      if (context.state !== "running") settle();
      return;
    }
    context = new AudioContext();
    build(context).catch(() => undefined);
  };
  for (const kind of ["pointerdown", "pointerup", "keydown"] as const)
    window.addEventListener(kind, wake);
  document.addEventListener("visibilitychange", settle);

  const ahead = new THREE.Vector3();
  const above = new THREE.Vector3();
  const hear: Ears["hear"] = (noise, at, loud, pitch) => {
    if (!studio || muted || studio.context.state !== "running") return;
    const { context: here, stage, voices, clips } = studio;
    const now = here.currentTime;
    const before = latest.get(noise);
    if (now - (before?.at ?? -1) < (APART[noise] ?? 0.2)) return;
    if (playing > (noise.startsWith("step") ? PATIENCE : CROWD)) return;
    const choice = clips[noise];
    const skip = 1 + Math.floor(Math.random() * Math.max(1, choice.length - 1));
    const clip = ((before?.clip ?? 0) + skip) % choice.length;
    const [start, long] = choice[clip]!;
    latest.set(noise, { at: now, clip });
    const rate = pitch * (0.95 + Math.random() * 0.1);
    const source = new AudioBufferSourceNode(here, { buffer: voices, playbackRate: rate });
    const gain = new GainNode(here, { gain: loud * (0.85 + Math.random() * 0.15) });
    const spot = place(here, at, NEAR, 0.7);
    source.connect(gain).connect(spot).connect(stage);
    playing += 1;
    source.onended = () => {
      playing -= 1;
      spot.disconnect();
    };
    source.start(now, start, long);
    return () => {
      gain.gain.setTargetAtTime(0, here.currentTime, FADING / 4);
      source.stop(here.currentTime + FADING);
    };
  };
  return {
    setMuted: (next) => {
      if (muted === next) return;
      muted = next;
      wake();
      settle();
    },
    hear,
    listen: (camera, { rain, thunder }) => {
      if (!studio) return;
      const { listener, currentTime } = studio.context;
      const { x, y, z } = camera.position;
      const near = Math.min(1, EARSHOT / camera.position.length());
      camera.getWorldDirection(ahead);
      above.set(0, 1, 0).applyQuaternion(camera.quaternion);
      const all = [
        [listener.positionX, x * near],
        [listener.positionY, y * near],
        [listener.positionZ, z * near],
        [listener.forwardX, ahead.x],
        [listener.forwardY, ahead.y],
        [listener.forwardZ, ahead.z],
        [listener.upX, above.x],
        [listener.upY, above.y],
        [listener.upZ, above.z],
      ] as const;
      for (const [param, value] of all) param.value = value;
      const dark = ease((8 - z) / 16);
      const lively = 1 - HUSHED * rain;
      studio.day.gain.setTargetAtTime(DAY * lively * Math.sqrt(1 - dark), currentTime, 0.4);
      studio.night.gain.setTargetAtTime(NIGHT * lively * Math.sqrt(dark), currentTime, 0.4);
      studio.rain.gain.setTargetAtTime(RAIN * rain, currentTime, 0.4);
      if (thunder === 0) return;
      const { far, high, loud } = THUNDER;
      const bearing = Math.random() * Math.PI * 2;
      const away = {
        x: x * near + Math.cos(bearing) * far,
        y: y * near + high,
        z: z * near + Math.sin(bearing) * far,
      };
      hear("thunder", away, loud * thunder, 0.8 + 0.2 * thunder);
    },
  };
}
