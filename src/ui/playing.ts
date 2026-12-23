import { createControls } from "./controls.ts";
import { make, makeButton, makeScreen, setAttribute, setText } from "./dom.ts";
import { drawAnimal, drawIcon, redrawIcon } from "./drawings.ts";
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

function createTaken(team: Team) {
  const animals = make("span", "animals");
  const element = make("div", "taken", make("span", "team", `${TEAM_NAMES[team]} lost`), animals);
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
  let shown = "";
  const toEnd = () => {
    element.scrollTop = element.scrollHeight;
  };
  return {
    element,
    toEnd,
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

function createTaunt(taunt: () => void) {
  const button = makeButton("corner taunt", taunt, drawIcon("taunt"));
  button.ariaLabel = "Taunt";
  return {
    button,
    update({ taunting }: HudState) {
      button.title = taunting ? "Stop the taunt" : "Taunt";
      setAttribute(button, "aria-pressed", String(taunting));
    },
  };
}

function createDrawer(
  playing: HTMLElement,
  onOpen: () => void,
  beside: HTMLElement,
  ...contents: HTMLElement[]
) {
  let open = false;
  const icon = drawIcon("menu");
  const drawer = make("div", "drawer", ...contents);
  const set = (next: boolean) => {
    open = next;
    playing.classList.toggle("open", open);
    drawer.inert = !open;
    redrawIcon(icon, open ? "close" : "menu");
    button.ariaLabel = open ? "Close the menu" : "Menu";
    setAttribute(button, "aria-expanded", String(open));
    if (open) onOpen();
  };
  const button = makeButton(
    "corner",
    () => {
      set(!open);
    },
    icon,
  );
  const element = make("div", "aside", beside, button, drawer);
  const close = () => {
    if (!open) return;
    if (drawer.contains(document.activeElement)) button.focus();
    set(false);
  };
  window.addEventListener("pointerdown", ({ target }) => {
    if (!(target instanceof Node && element.contains(target))) close();
  });
  element.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  set(false);
  return { element, close };
}

export function createPlaying(actions: HudActions, say: (text: string) => void): Screen {
  const element = makeScreen("playing", "Game");
  const status = make("p", "status");
  const pulse = make("span", "pulse");
  const caption = make("p", "caption none");
  const losses = [createTaken("pride"), createTaken("outcast")];
  const moveList = createMoveList();
  const turn = make("p", "turn");
  const controls = createControls(
    {
      ...actions,
      hint() {
        drawer.close();
        actions.hint();
      },
      quit() {
        drawer.close();
        actions.quit();
      },
    },
    say,
  );
  const taunt = createTaunt(() => {
    actions.taunt();
  });
  const drawer = createDrawer(
    element,
    moveList.toEnd,
    taunt.button,
    turn,
    controls.element,
    make("div", "losses", ...losses.map((loss) => loss.element)),
    moveList.element,
  );
  element.append(caption, status, pulse, drawer.element);
  return {
    element,
    update(state: HudState) {
      if (state.phase !== "playing" || state.promoting) drawer.close();
      setText(status, statusText(state));
      setText(turn, statusText(state));
      pulse.classList.toggle("thinking", state.thinking);
      const named = captionText(state);
      caption.classList.toggle("none", !named);
      if (named) setText(caption, named);
      element.classList.toggle("check", state.check !== null);
      element.classList.toggle("parading", state.parading);
      for (const loss of losses) loss.update(state);
      moveList.update(state);
      taunt.update(state);
      controls.update(state);
    },
  };
}
