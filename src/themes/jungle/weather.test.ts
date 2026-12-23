import { describe, expect, it } from "vitest";
import { seeded } from "./seeded.ts";
import { type Sky, createWeather, isSeason } from "./weather.ts";

const DT = 1 / 30;

function watch(seconds: number, seed: number, see: (sky: Readonly<Sky>, past: number) => void) {
  const weather = createWeather(seeded(seed));
  for (let past = 0; past < seconds; past += DT) {
    weather.update(DT);
    see(weather.sky, past);
  }
}

describe("the weather", () => {
  it.each([3, 77, 901])("is mostly fair and brings a shower now and then, seed %i", (seed) => {
    let rainy = 0;
    let showers = 0;
    let first = Infinity;
    let raining = false;
    watch(1800, seed, ({ rain }, past) => {
      if (rain > 0.1) rainy += DT;
      if (rain > 0.1 && !raining) {
        showers += 1;
        first = Math.min(first, past);
      }
      raining = rain > 0.1;
    });
    expect(first).toBeGreaterThan(80);
    expect(first).toBeLessThan(130);
    expect(showers).toBeGreaterThan(4);
    expect(rainy / 1800).toBeLessThan(0.35);
  });

  it("changes softly, except for a flash", () => {
    const last: Partial<Sky> = {};
    watch(900, 12, (sky) => {
      for (const name of ["cloud", "rain", "wet", "mist"] as const) {
        expect(sky[name]).toBeGreaterThanOrEqual(0);
        expect(sky[name]).toBeLessThanOrEqual(1);
        expect(Math.abs(sky[name] - (last[name] ?? 0))).toBeLessThan(0.01);
        last[name] = sky[name];
      }
    });
  });

  it("darkens before it rains and leaves the ground wet and misty afterwards", () => {
    let gloom = 0;
    let started = false;
    let wettest = 0;
    let after = 0;
    watch(260, 5, ({ cloud, rain, wet, mist }) => {
      if (rain > 0.05 && !started) [started, gloom] = [true, cloud];
      wettest = Math.max(wettest, wet);
      if (started && rain < 0.02) after = Math.max(after, mist);
    });
    expect(gloom).toBeGreaterThan(0.7);
    expect(wettest).toBeGreaterThan(0.9);
    expect(after).toBeGreaterThan(0.5);
  });

  it("lets every thunder follow its flash, and never flashes twice within seconds", () => {
    const flashes: number[] = [];
    const claps: number[] = [];
    let before = 0;
    watch(1800, 41, ({ flash, thunder }, past) => {
      if (flash > before + 0.2) flashes.push(past);
      if (thunder > 0) claps.push(past);
      before = flash;
    });
    expect(flashes.length).toBeGreaterThan(8);
    expect(claps).toHaveLength(flashes.length);
    claps.forEach((clap, i) => {
      expect(clap - flashes[i]!).toBeGreaterThan(0.8);
      expect(clap - flashes[i]!).toBeLessThan(5);
    });
    flashes.slice(1).forEach((flash, i) => {
      expect(flash - flashes[i]!).toBeGreaterThan(6);
    });
  });

  it("thunders in a shower that was asked for too", () => {
    const weather = createWeather(seeded(8));
    weather.turn("shower");
    let claps = 0;
    for (let past = 0; past < 40; past += DT) {
      weather.update(DT);
      if (weather.sky.thunder > 0) claps += 1;
    }
    expect(claps).toBeGreaterThan(0);
  });

  it("can be asked for by name", () => {
    expect(isSeason("shower")).toBe(true);
    expect(isSeason("snow")).toBe(false);
    expect(isSeason(null)).toBe(false);
  });
});
