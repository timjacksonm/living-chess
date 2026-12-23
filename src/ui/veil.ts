import { make, makeButton, setAttribute, setText } from "./dom.ts";

const HASTE = 5;
const FASTEST = 0.9;
const PATIENCE = 14;
const AHEAD = 0.035;
const LONGEST = 0.1;

export interface Growth {
  reach: (share: number) => void;
  step: (dt: number) => number;
}

export function createGrowth(): Growth {
  let reached = 0;
  let shown = 0;
  let waited = 0;
  return {
    reach: (share) => {
      if (share <= reached) return;
      reached = Math.min(1, share);
      waited = 0;
    },
    step: (dt) => {
      waited += dt;
      const hope = reached < 1 ? AHEAD * (1 - Math.exp(-waited / PATIENCE)) : 0;
      const goal = Math.min(reached < 1 ? 0.99 : 1, reached + hope);
      const pull = Math.max(0.02, (goal - shown) * HASTE);
      shown = Math.max(shown, Math.min(goal, shown + Math.min(pull, FASTEST) * dt));
      return shown;
    },
  };
}

const HANDHELD = "(hover: none) and (pointer: coarse)";

export function askHandheld(element: HTMLElement): Promise<void> {
  if (!window.matchMedia(HANDHELD).matches) return Promise.resolve();
  return new Promise((resolve) => {
    const anyway = makeButton("anyway", resolve, "Try it here anyway");
    element.replaceChildren(
      make(
        "div",
        "notice",
        make("p", "title", "Living Chess"),
        make("p", "", "This jungle is made for a computer. Open it in Chrome on a PC or Mac."),
        make("p", "aside", "It needs a strong graphics card, and it's a download of about 80 MB."),
        anyway,
      ),
    );
  });
}

export interface Veil {
  reach: (share: number) => void;
  lift: () => Promise<void>;
  fail: () => void;
}

export function createVeil(element: HTMLElement): Veil {
  const growth = createGrowth();
  const count = make("p", "count", "0%");
  const vine = make("span", "vine");
  const glint = make("span", "glint");
  const bar = make("div", "bar", vine, glint);
  bar.setAttribute("role", "progressbar");
  bar.ariaLabel = "Loading the jungle";
  element.replaceChildren(make("div", "growth", count, bar));
  let last = performance.now();
  let done = false;
  let full: () => void = () => undefined;
  const grown = new Promise<void>((resolve) => {
    full = resolve;
  });
  const draw = (now: number) => {
    if (done) return;
    const shown = growth.step(Math.min(LONGEST, Math.max(0, now - last) / 1000));
    last = now;
    const percent = Math.floor(shown * 100);
    setText(count, `${String(percent)}%`);
    setAttribute(bar, "aria-valuenow", String(percent));
    vine.style.transform = `scaleX(${shown.toFixed(4)})`;
    if (shown >= 1) {
      done = true;
      full();
      return;
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return {
    reach: growth.reach,
    lift: async () => {
      growth.reach(1);
      await grown;
      element.classList.add("gone");
    },
    fail: () => {
      done = true;
      element.classList.add("failed");
      element.replaceChildren(
        make("p", "", "The board couldn't load. Reload the page to try again."),
      );
    },
  };
}
