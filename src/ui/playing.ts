import { createControls } from "./controls.ts";
import { make, makeScreen, setText } from "./dom.ts";
import { drawAnimal } from "./drawings.ts";
import type { HudActions, HudState, Screen, Team } from "./state.ts";
import {
  TEAM_NAMES,
  animalOf,
  captionText,
  countTaken,
  statusText,
  takenText,
  turnsOf,
} from "./words.ts";

const REST_AFTER = 4000;

function createTaken(team: Team) {
  const animals = make("span", "animals");
  const element = make("div", "taken", make("span", "team", TEAM_NAMES[team]), animals);
  element.setAttribute("role", "img");
  let shown = "";
  return {
    element,
    update({ taken }: HudState) {
      const lost = taken[team];
      const key = lost.join();
      if (key === shown && element.ariaLabel) return;
      shown = key;
      element.ariaLabel = takenText(lost, team);
      element.classList.toggle("none", lost.length === 0);
      animals.replaceChildren(
        ...countTaken(lost).map(({ kind, count }) => {
          const loss = make("span", "loss", drawAnimal(animalOf(kind, team)));
          if (count > 1) loss.append(make("span", "count", String(count)));
          return loss;
        }),
      );
    },
  };
}

function createMoveList() {
  const list = make("ol", "turns");
  const element = make("div", "moves", list);
  element.tabIndex = 0;
  element.setAttribute("role", "region");
  element.ariaLabel = "Moves";
  element.hidden = true;
  let shown = "";
  const toEnd = () => {
    element.scrollTop = element.scrollHeight;
  };
  return {
    element,
    toggle() {
      element.hidden = !element.hidden;
      toEnd();
      return !element.hidden;
    },
    update({ moves }: HudState) {
      const key = moves.join(" ");
      if (key === shown && list.childElementCount > 0) return;
      shown = key;
      const turns = turnsOf(moves).map(([first, second], index) =>
        make(
          "li",
          "",
          make("span", "number", String(index + 1)),
          make("span", "", first),
          make("span", "", second),
        ),
      );
      list.replaceChildren(...(turns.length > 0 ? turns : [make("li", "empty", "No moves yet")]));
      toEnd();
    },
  };
}

function restWhenIdle(element: HTMLElement): () => void {
  let timer = 0;
  const wake = () => {
    window.clearTimeout(timer);
    element.classList.remove("resting");
    timer = window.setTimeout(() => {
      element.classList.add("resting");
    }, REST_AFTER);
  };
  for (const event of ["pointermove", "pointerdown", "keydown", "focusin"]) {
    window.addEventListener(event, wake, { passive: true });
  }
  return wake;
}

function summary(state: HudState): string {
  const { phase, turn, thinking, busy, check, moves, taken, canUndo, canHint, pace, muted } = state;
  const visible = [phase, turn, thinking, busy, check, moves.length, canUndo, canHint, pace, muted];
  return [...visible, taken.pride.length, taken.outcast.length].join();
}

export function createPlaying(actions: HudActions, say: (text: string) => void): Screen {
  const element = makeScreen("playing", "Game");
  const status = make("p", "status");
  const caption = make("p", "caption none");
  const losses = [createTaken("pride"), createTaken("outcast")];
  const moveList = createMoveList();
  const controls = createControls(actions, () => moveList.toggle(), say);
  element.append(
    make("div", "losses", ...losses.map((loss) => loss.element)),
    caption,
    status,
    moveList.element,
    controls.element,
  );
  const wake = restWhenIdle(element);
  let shown = "";
  return {
    element,
    update(state: HudState) {
      setText(status, statusText(state));
      status.classList.toggle("thinking", state.thinking);
      const named = captionText(state);
      caption.classList.toggle("none", !named);
      if (named) setText(caption, named);
      element.classList.toggle("check", state.check !== null);
      for (const loss of losses) loss.update(state);
      moveList.update(state);
      controls.update(state);
      const key = summary(state);
      if (key !== shown) wake();
      shown = key;
    },
  };
}
