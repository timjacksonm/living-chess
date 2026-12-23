import type { Ears, Noise } from "../../sound/noises.ts";
import type { Bird, BirdName } from "./flock.ts";

type Span = readonly [least: number, most: number];

export const CRIES: Record<BirdName, { noise: Noise; loud: number; lasts: number }> = {
  parrot: { noise: "parrot_whistle", loud: 0.17, lasts: 0.75 },
  turaco: { noise: "turaco_call", loud: 0.2, lasts: 2.9 },
  hornbill: { noise: "hornbill_call", loud: 0.17, lasts: 1.3 },
};
const WINGBEATS = { noise: "hornbill_wings", loud: 0.25, near: 10 } as const;
const FLUTTER = { noise: "wings_flutter", loud: 0.25, rests: 30 } as const;
const FIRST: Span = [25, 60];
export const EVERY: Span = [80, 190];
const ANSWERS = { often: 0.35, after: [0.5, 1.6] } as const;
const AGAIN = 2;
const UNHEARD: Span = [10, 30];

export function createChorus(birds: readonly Bird[], random: () => number = Math.random) {
  const range = ([least, most]: Span) => least + (most - least) * random();
  let wait = range(FIRST);
  let quiet = 0;
  let calling: { bird: Bird; left: number; stop: () => void } | null = null;
  let answer: { bird: Bird; wait: number } | null = null;

  const sits = (bird: Bird) =>
    bird.state.kind === "perched" &&
    bird.state.since > 1.5 &&
    bird.state.left > CRIES[bird.name].lasts + 0.5;
  const passes = ({ name, state, at }: Bird) =>
    name === "hornbill" && state.kind === "flying" && Math.hypot(at.x, at.z) < WINGBEATS.near;

  const cry = (bird: Bird, ears: Ears) => {
    if (bird.state.kind !== "perched") return false;
    const { noise, loud, lasts } = CRIES[bird.name];
    const stop = ears.hear(noise, bird.at, loud, 1);
    if (!stop) return false;
    bird.state.habit.call(lasts);
    calling = { bird, left: lasts, stop };
    return true;
  };

  return (dt: number, stormy: boolean, ears: Ears) => {
    quiet -= dt;
    for (const bird of birds) {
      if (!bird.scared || bird.state.kind !== "flying") continue;
      bird.scared = false;
      if (quiet > 0) continue;
      ears.hear(FLUTTER.noise, bird.at, FLUTTER.loud, bird.name === "hornbill" ? 0.75 : 1);
      quiet = FLUTTER.rests;
    }
    if (calling) {
      calling.left -= dt;
      const flushed = calling.bird.state.kind !== "perched";
      if (flushed) calling.stop();
      if (flushed || calling.left <= 0) calling = null;
    }
    if (stormy) {
      answer = null;
      return;
    }
    if (answer) {
      answer.wait -= dt;
      if (answer.wait <= 0) {
        if (sits(answer.bird)) cry(answer.bird, ears);
        answer = null;
      }
    }
    wait -= dt;
    if (wait > 0) return;
    const able = birds.filter((bird) => sits(bird) || passes(bird));
    const bird = able[Math.floor(random() * able.length)];
    if (!bird) {
      wait = AGAIN;
      return;
    }
    const passing = passes(bird);
    const heard = passing
      ? ears.hear(WINGBEATS.noise, bird.at, WINGBEATS.loud, 1) !== undefined
      : cry(bird, ears);
    wait = range(heard ? EVERY : UNHEARD);
    if (heard && !passing && bird.mate && random() < ANSWERS.often)
      answer = { bird: bird.mate, wait: CRIES[bird.name].lasts + range(ANSWERS.after) };
  };
}
