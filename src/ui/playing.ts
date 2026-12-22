import { createControls, makeControl } from "./controls.ts";
import { make, makeScreen, setAttribute, setText } from "./dom.ts";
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

const LINGER = 1200;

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

function createDock(playing: HTMLElement, controls: HTMLElement, moves: HTMLElement): HTMLElement {
  let timer = 0;
  let pinned = false;
  const set = (open: boolean) => {
    window.clearTimeout(timer);
    pinned &&= open;
    playing.classList.toggle("open", open);
    controls.inert = !open;
    setAttribute(more.button, "aria-expanded", String(open));
  };
  const more = makeControl("more", "Menu", () => {
    pinned = !pinned;
    set(pinned);
  });
  more.button.classList.add("more");
  more.button.ariaLabel = "Menu";
  const dock = make("div", "dock", more.button, controls);
  dock.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch") set(true);
  });
  dock.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch" || pinned) return;
    timer = window.setTimeout(set, LINGER, false);
  });
  window.addEventListener("pointerdown", ({ target }) => {
    if (target instanceof Node && (dock.contains(target) || moves.contains(target))) return;
    set(false);
  });
  dock.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    more.button.focus();
    set(false);
  });
  set(false);
  return dock;
}

export function createPlaying(actions: HudActions, say: (text: string) => void): Screen {
  const element = makeScreen("playing", "Game");
  const status = make("p", "status");
  const pulse = make("span", "pulse");
  const caption = make("p", "caption none");
  const losses = [createTaken("pride"), createTaken("outcast")];
  const moveList = createMoveList();
  const controls = createControls(actions, () => moveList.toggle(), say);
  element.append(
    make("div", "losses", ...losses.map((loss) => loss.element)),
    caption,
    status,
    pulse,
    moveList.element,
    createDock(element, controls.element, moveList.element),
  );
  return {
    element,
    update(state: HudState) {
      setText(status, statusText(state));
      pulse.classList.toggle("thinking", state.thinking);
      const named = captionText(state);
      caption.classList.toggle("none", !named);
      if (named) setText(caption, named);
      element.classList.toggle("check", state.check !== null);
      for (const loss of losses) loss.update(state);
      moveList.update(state);
      controls.update(state);
    },
  };
}
