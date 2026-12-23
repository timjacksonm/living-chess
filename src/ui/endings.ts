import { make, makeButton, makeScreen, setText } from "./dom.ts";
import { drawAnimal } from "./drawings.ts";
import type { Contest, HudActions, HudState, Promotion, Screen } from "./state.ts";
import { animalOf, resultText } from "./words.ts";

const PROMOTIONS: readonly Promotion[] = ["queen", "rook", "bishop", "knight"];

export function createPromotion(actions: HudActions): Screen {
  const element = makeScreen("promotion", "Promotion");
  const question = make("h2");
  const choices = PROMOTIONS.map((kind) => {
    const animal = animalOf(kind, "pride");
    return makeButton(
      "become",
      () => {
        actions.promote(kind);
      },
      drawAnimal(animal),
      make("span", "", animal),
    );
  });
  const wait = makeButton(
    "plain",
    () => {
      actions.promote(null);
    },
    "Not yet",
  );
  element.addEventListener("keydown", (event) => {
    if (event.key === "Escape") actions.promote(null);
  });
  element.append(question, make("div", "becoming", ...choices), wait);
  return {
    element,
    update({ team }: HudState) {
      setText(question, `Your ${animalOf("pawn", team)} becomes`);
    },
  };
}

export function createOver(actions: HudActions): Screen {
  const element = makeScreen("over", "The end");
  const title = make("h2");
  const detail = make("p");
  let contest: Contest = { team: "pride", level: 1, own: null };
  const again = makeButton(
    "primary",
    () => {
      actions.start(contest);
    },
    "Play again",
  );
  const back = makeButton(
    "plain",
    () => {
      actions.quit();
    },
    "Back to the start",
  );
  const undo = makeButton(
    "plain",
    () => {
      actions.undo();
    },
    "Take it back",
  );
  element.append(title, detail, make("div", "buttons", again, undo, back));
  return {
    element,
    update(state: HudState) {
      if (state.phase !== "over") return;
      undo.hidden = !state.canUndo;
      const { team, level, own } = state;
      contest = { team, level, own };
      setText(again, own === null ? "Play again" : "Watch another");
      const text = resultText(state);
      setText(title, text.title);
      setText(detail, text.detail);
    },
  };
}
