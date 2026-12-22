const WINDOW = 90;
const SETTLE = 20;
const SLOWEST = 1000 / 55;
const PAUSE = 1000;
const PATIENCE = 20;
const WORTHWHILE = 0.93;

export const LADDER: readonly number[] = [2, 1.75, 1.5, 1.25, 1];

export interface Pacer {
  frame: (now: number) => void;
}

export function createPacer(apply: (pixelRatio: number) => void, screenRatio: number): Pacer {
  const sharpest = Math.min(2, Math.max(1, screenRatio));
  const steps = [sharpest, ...LADDER.filter((ratio) => ratio < sharpest)];
  let step = 0;
  let last = -Infinity;
  let spent = 0;
  let count = -WINDOW;
  let calm = 0;
  let rest = 0;
  let patience = PATIENCE;
  let descent: number | null = null;

  const use = (next: number) => {
    step = next;
    count = -SETTLE;
    calm = 0;
    apply(steps[step] ?? 1);
  };

  const judge = (average: number) => {
    if (rest > 0) {
      rest -= 1;
      return;
    }
    if (average <= SLOWEST) {
      descent = null;
      calm += 1;
      if (step === 0 || calm < patience) return;
      patience *= 2;
      use(step - 1);
      return;
    }
    calm = 0;
    descent ??= average;
    if (step < steps.length - 1) {
      use(step + 1);
    } else if (step > 0 && average > descent * WORTHWHILE) {
      descent = null;
      rest = patience;
      patience *= 2;
      use(0);
    }
  };

  apply(sharpest);
  return {
    frame: (now) => {
      const gap = now - last;
      last = now;
      if (gap > PAUSE) {
        count = Math.min(count, 0);
        spent = 0;
        return;
      }
      count += 1;
      if (count <= 0) return;
      spent += gap;
      if (count < WINDOW) return;
      const average = spent / count;
      count = 0;
      spent = 0;
      judge(average);
    },
  };
}
