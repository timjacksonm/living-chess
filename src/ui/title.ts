import { LEVELS } from "../chess/levels.ts";
import { make, makeButton, makeScreen } from "./dom.ts";
import type { Contest, HudActions, HudState, Screen, Team } from "./state.ts";
import { TEAM_NAMES, otherTeam } from "./words.ts";

interface Choice<T> {
  readonly value: T;
  readonly name: string;
  readonly line?: string;
}

const SIDES: readonly Choice<Team | "neither">[] = [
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
  {
    value: "neither",
    name: "Neither",
    line: "Sit back in the shade and watch them fight it out.",
  },
];

const RIVALS: readonly Choice<number>[] = LEVELS.map(({ id, name, description }) => ({
  value: id,
  name,
  line: description,
}));
const TEMPERS: readonly Choice<number>[] = LEVELS.map(({ id, name }) => ({ value: id, name }));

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
    const words = line ? [" ", make("span", "line", line)] : [];
    element.append(make("label", "choice", input, make("span", "name", name), ...words));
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
  let seat: Team = "pride";
  const sides = makeChoices("side", "Your side", SIDES, (side) => {
    arrange();
    if (side === "neither") return;
    seat = side;
    actions.chooseSide(side);
  });
  const rivals = makeChoices("rival", "Your rival (difficulty setting)", RIVALS);
  const tempers = {
    pride: makeChoices("pride", `${TEAM_NAMES.pride} fights like a`, TEMPERS),
    outcast: makeChoices("outcast", `${TEAM_NAMES.outcast} fight like a`, TEMPERS),
  };
  const both = make("div", "both", tempers.pride.element, tempers.outcast.element);
  const arrange = () => {
    both.hidden = sides.selected() !== "neither";
    rivals.element.hidden = !both.hidden;
  };
  const contest = (): Contest => {
    const side = sides.selected() ?? "pride";
    if (side !== "neither") return { team: side, level: rivals.selected() ?? 1, own: null };
    const levels = {
      pride: tempers.pride.selected() ?? 1,
      outcast: tempers.outcast.selected() ?? 1,
    };
    return { team: seat, level: levels[otherTeam(seat)], own: levels[seat] };
  };
  const start = makeButton(
    "primary",
    () => {
      actions.start(contest());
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
      make("h1", "", "Living Chess"),
      sides.element,
      rivals.element,
      both,
      make("div", "buttons", start, resume),
    ),
  );

  let open = false;
  return {
    element,
    update({ phase, team, level, own, saved }: HudState) {
      const opening = phase === "title" && !open;
      open = phase === "title";
      if (resume.hidden === saved) resume.hidden = !saved;
      if (!opening) return;
      seat = team;
      sides.select(own === null ? team : "neither");
      rivals.select(level);
      tempers[team].select(own ?? level);
      tempers[otherTeam(team)].select(level);
      arrange();
    },
  };
}
