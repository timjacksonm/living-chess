import "./hud.css";
import { make, setText, show } from "./dom.ts";
import { createOver, createPromotion } from "./endings.ts";
import { createPlaying } from "./playing.ts";
import type { HudActions, HudState } from "./state.ts";
import { createTitle } from "./title.ts";
import { resultText, statusText } from "./words.ts";

export type { Contest, HudActions, HudState, Pace, Team } from "./state.ts";

export interface Hud {
  wake: () => void;
  update(state: HudState): void;
}

function announcement(state: HudState): string {
  if (state.phase === "over") {
    const { title, detail } = resultText(state);
    return `${title}. ${detail}`;
  }
  return statusText(state);
}

export function createHud(root: HTMLElement, actions: HudActions): Hud {
  const live = make("p", "live");
  live.setAttribute("role", "status");
  live.ariaLive = "polite";
  const say = (text: string) => {
    setText(live, text);
  };

  const title = createTitle(actions);
  const playing = createPlaying(actions, say);
  const promotion = createPromotion(actions);
  const over = createOver(actions);
  const screens = [title, playing, promotion, over];
  const layer = make("div", "hud", ...screens.map((screen) => screen.element), live);
  layer.inert = true;
  root.append(layer);

  const screenFor = ({ phase, promoting }: HudState) => {
    if (phase === "title") return title;
    if (phase === "over") return over;
    return promoting ? promotion : playing;
  };

  let shown: ReturnType<typeof screenFor> | null = null;
  let announced = "";
  return {
    update(state) {
      for (const screen of screens) screen.update(state);
      const next = screenFor(state);
      if (next !== shown) show(screens, next, shown !== null);
      shown = next;
      const news = announcement(state);
      if (news !== announced) say(news);
      announced = news;
    },
    wake: () => {
      layer.inert = false;
    },
  };
}
