import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { looped } from "./loop.ts";
import { CALLS, FOOTFALLS, NOISES, VOICES } from "./noises.ts";
import { createSound } from "./sound.ts";

const clips = JSON.parse(
  readFileSync(new URL("../../public/assets/sound/voices.json", import.meta.url), "utf8"),
) as Record<string, [start: number, long: number][]>;

describe("the recordings", () => {
  it("hold at least two takes of every noise, apart from each other", () => {
    expect(Object.keys(clips).sort()).toEqual([...NOISES].sort());
    for (const takes of Object.values(clips)) expect(takes.length).toBeGreaterThan(1);
    const all = Object.values(clips)
      .flat()
      .sort(([a], [b]) => a - b);
    all.slice(1).forEach(([start], i) => {
      const [before, long] = all[i]!;
      expect(start - before - long).toBeGreaterThan(0.05);
    });
  });

  it("give every kind of animal a voice and footfalls", () => {
    for (const voice of Object.values(VOICES)) expect(Object.keys(voice)).toEqual([...CALLS]);
    expect(Object.keys(FOOTFALLS)).toEqual(Object.keys(VOICES));
  });
});

describe("a loop", () => {
  it("joins its end to its start without a step", () => {
    const wave = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / 40));
    const loop = looped(wave, 1000);
    expect(loop).toHaveLength(4000);
    expect(Math.abs(loop[0]! - loop.at(-1)!)).toBeLessThan(0.05);
  });
});

describe("the sound", () => {
  let allowed = false;
  let played = 0;
  let contexts: { state: string }[] = [];
  const page = Object.assign(new EventTarget(), { hidden: false });
  let screen = new EventTarget();
  const pcm = {
    duration: 1,
    length: 48_000 * 8,
    sampleRate: 48_000,
    getChannelData: () => new Float32Array(48_000 * 8),
    copyToChannel: () => undefined,
  };
  const levels: number[] = [];
  const param = () => ({
    value: 0,
    setTargetAtTime: (level: number) => {
      levels.push(level);
    },
  });
  class Piece {
    gain = param();
    connect<Next>(next: Next): Next {
      return next;
    }
    disconnect() {
      return undefined;
    }
    start(_at: number, _from: number, long?: number) {
      if (long !== undefined) played += 1;
    }
  }
  class Context {
    state = "suspended";
    currentTime = 5;
    sampleRate = 48_000;
    destination = new Piece();
    listener = Object.fromEntries(
      ["position", "forward", "up"].flatMap((name) =>
        ["X", "Y", "Z"].map((axis) => [name + axis, param()]),
      ),
    );
    constructor() {
      contexts.push(this);
    }
    resume() {
      if (allowed) this.state = "running";
      return Promise.resolve();
    }
    suspend() {
      this.state = "suspended";
      return Promise.resolve();
    }
    createBuffer = () => pcm;
    decodeAudioData = () => Promise.resolve(pcm);
  }

  beforeEach(() => {
    [allowed, played, contexts, screen] = [false, 0, [], new EventTarget()];
    page.hidden = false;
    vi.useFakeTimers();
    vi.stubGlobal("window", Object.assign(screen, { setTimeout, clearTimeout }));
    vi.stubGlobal("document", page);
    vi.stubGlobal("AudioContext", Context);
    for (const name of [
      "GainNode",
      "PannerNode",
      "ConvolverNode",
      "DynamicsCompressorNode",
      "AudioBufferSourceNode",
    ])
      vi.stubGlobal(name, Piece);
    vi.stubGlobal("fetch", () =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(clips),
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const at = { x: 0, y: 0, z: 0 };
  const make = async (muted: boolean) => {
    const sound = createSound("/", at, muted);
    await vi.advanceTimersByTimeAsync(1);
    return sound;
  };
  const touch = async (kind: string) => {
    screen.dispatchEvent(new Event(kind));
    await vi.advanceTimersByTimeAsync(1);
  };

  it("starts at the first touch the browser accepts", async () => {
    const sound = await make(false);
    expect(contexts).toHaveLength(0);
    await touch("keydown");
    sound.hear("bite", at, 1, 1);
    expect(played).toBe(0);
    allowed = true;
    await touch("pointerup");
    sound.hear("bite", at, 1, 1);
    expect([contexts.length, played]).toEqual([1, 1]);
  });

  it("stays off for a muted player until they turn it on", async () => {
    allowed = true;
    const sound = await make(true);
    await touch("pointerdown");
    expect(contexts).toHaveLength(0);
    sound.setMuted(false);
    await vi.advanceTimersByTimeAsync(1);
    sound.hear("bite", at, 1, 1);
    expect(played).toBe(1);
    sound.setMuted(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(contexts[0]?.state).toBe("suspended");
    await touch("pointerdown");
    expect(contexts[0]?.state).toBe("suspended");
  });

  it("lets the rain be heard as hard as it falls, and thunder once per clap", async () => {
    allowed = true;
    const sound = await make(false);
    await touch("pointerdown");
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 23, 15);
    const heard = (rain: number, thunder: number) => {
      levels.length = 0;
      sound.listen(camera, { rain, thunder });
      return [...levels];
    };
    const [day = 0, , none] = heard(0, 0);
    const [hushed = 0, , pouring = 0] = heard(1, 0);
    expect(none).toBe(0);
    expect(pouring).toBeGreaterThan(0.1);
    expect(hushed).toBeLessThan(day / 2);
    expect(played).toBe(0);
    heard(1, 0.7);
    heard(1, 0);
    expect(played).toBe(1);
  });

  it("rests while the page is hidden", async () => {
    allowed = true;
    await make(false);
    await touch("pointerdown");
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(contexts[0]?.state).toBe("suspended");
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    expect(contexts[0]?.state).toBe("running");
  });
});
