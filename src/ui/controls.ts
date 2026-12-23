import { make, makeButton, setAttribute, setText } from "./dom.ts";
import { drawIcon, redrawIcon, type Icon } from "./drawings.ts";
import type { HudActions, HudState, Pace } from "./state.ts";
import { nextPace } from "./words.ts";

const LEAVE_PATIENCE = 4000;

function makeControl(icon: Icon, label: string, onClick: () => void) {
  const drawing = drawIcon(icon);
  const name = make("span", "name", label);
  const button = makeButton("control", onClick, drawing, name);
  return {
    button,
    set(next: Icon, text: string) {
      redrawIcon(drawing, next);
      setText(name, text);
    },
    enable(enabled: boolean) {
      setAttribute(button, "aria-disabled", String(!enabled));
    },
  };
}

function makeLeave(quit: () => void, say: (text: string) => void): HTMLButtonElement {
  let timer = 0;
  const leave = makeControl("leave", "Leave the game", () => {
    if (leave.button.classList.contains("asking")) {
      calm();
      quit();
      return;
    }
    leave.button.classList.add("asking");
    leave.set("leave", "Really leave?");
    say("Leave the game? Press again to leave.");
    timer = window.setTimeout(calm, LEAVE_PATIENCE);
  });
  const calm = () => {
    window.clearTimeout(timer);
    leave.button.classList.remove("asking");
    leave.set("leave", "Leave the game");
  };
  leave.button.addEventListener("blur", calm);
  leave.button.addEventListener("keydown", (event) => {
    if (event.key === "Escape") calm();
  });
  return leave.button;
}

export function createControls(actions: HudActions, say: (text: string) => void) {
  let pace: Pace = "calm";
  let muted = false;
  const undo = makeControl("undo", "Take back a move", () => {
    actions.undo();
  });
  const hint = makeControl("hint", "Show a hint", () => {
    actions.hint();
  });
  const view = makeControl("view", "Turn the view", () => {
    actions.turnView();
  });
  const speed = makeControl("calm", "Pace: calm", () => {
    actions.setPace(nextPace(pace));
  });
  const sound = makeControl("sound", "Sound: on", () => {
    actions.setMuted(!muted);
  });
  const element = make(
    "div",
    "controls",
    undo.button,
    hint.button,
    view.button,
    speed.button,
    sound.button,
    makeLeave(() => {
      actions.quit();
    }, say),
  );
  return {
    element,
    update(state: HudState) {
      undo.button.hidden = hint.button.hidden = state.own !== null;
      pace = state.pace;
      muted = state.muted;
      undo.enable(state.canUndo);
      hint.enable(state.canHint);
      speed.set(pace, `Pace: ${pace}`);
      sound.set(muted ? "muted" : "sound", muted ? "Sound: off" : "Sound: on");
    },
  };
}
