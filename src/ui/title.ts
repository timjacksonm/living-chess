import { LEVELS } from "../chess/levels.ts";
import { make, makeButton, makeScreen } from "./dom.ts";
import type { HudActions, HudState, Screen, Team } from "./state.ts";
import { TEAM_NAMES } from "./words.ts";

interface Choice<T> {
  readonly value: T;
  readonly name: string;
  readonly line: string;
}

const SIDES: readonly Choice<Team>[] = [
  {
    value: "pride",
    name: TEAM_NAMES.pride,
    line: "Golden and proud, wreathed in marigolds. They move first.",
  },
  {
    value: "outcast",
    name: TEAM_NAMES.outcast,
    line: "Dark and scarred, dressed in thorns. They wait, and answer.",
  },
];

const RIVALS: readonly Choice<number>[] = LEVELS.map(({ id, name, description }) => ({
  value: id,
  name,
  line: description,
}));

function makeChoices<T extends string | number>(
  group: string,
  legend: string,
  choices: readonly Choice<T>[],
  chosen: (value: T) => void = () => undefined,
) {
  const inputs = new Map<T, HTMLInputElement>();
  const element = make("fieldset", `choices ${group}`, make("legend", "", legend));
  for (const { value, name, line } of choices) {
    const input = make("input");
    input.type = "radio";
    input.name = `hud-${group}`;
    input.value = String(value);
    input.addEventListener("change", () => {
      chosen(value);
    });
    inputs.set(value, input);
    element.append(
      make("label", "choice", input, make("span", "name", name), " ", make("span", "line", line)),
    );
  }
  return {
    element,
    select(value: T) {
      const input = inputs.get(value);
      if (input) input.checked = true;
    },
    selected: () => choices.find(({ value }) => inputs.get(value)?.checked)?.value,
  };
}

export function createTitle(actions: HudActions): Screen {
  const element = makeScreen("title", "Start");
  const sides = makeChoices("side", "Your side", SIDES, (team) => {
    actions.chooseSide(team);
  });
  const rivals = makeChoices("rival", "Your rival", RIVALS);
  const start = makeButton(
    "primary",
    () => {
      actions.start({ team: sides.selected() ?? "pride", level: rivals.selected() ?? 1 });
    },
    "Begin",
  );
  const resume = makeButton(
    "plain",
    () => {
      actions.resume();
    },
    "Continue",
  );

  element.append(
    make(
      "div",
      "menu",
      make("h1", "", "Chess 5.6"),
      sides.element,
      rivals.element,
      make("div", "buttons", start, resume),
    ),
  );

  let open = false;
  return {
    element,
    update({ phase, team, level, saved }: HudState) {
      const opening = phase === "title" && !open;
      open = phase === "title";
      if (resume.hidden === saved) resume.hidden = !saved;
      if (!opening) return;
      sides.select(team);
      rivals.select(level);
    },
  };
}
