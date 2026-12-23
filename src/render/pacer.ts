const WINDOW = 90;
const SETTLE = 20;
const SLOWEST = 1000 / 55;
const PAUSE = 1000;
const PATIENCE = 20;
const WORTHWHILE = 0.93;

export const LADDER: readonly number[] = [1, 0.85, 0.72, 0.6, 0.5];

export interface Pacer {
  frame: (now: number) => void;
}

export function createPacer(apply: (detail: number) => void): Pacer {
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
    apply(LADDER[step] ?? 1);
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
    if (step < LADDER.length - 1) {
      use(step + 1);
    } else if (step > 0 && average > descent * WORTHWHILE) {
      descent = null;
      rest = patience;
      patience *= 2;
      use(0);
    }
  };

  apply(1);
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
