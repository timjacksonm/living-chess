import type { Spot } from "../board/paths.ts";
import { chase } from "./chase.ts";
import { clinch } from "./clinch.ts";
import { dart } from "./dart.ts";
import { defy } from "./defy.ts";
import { unitOf } from "./duel.ts";
import { kick } from "./kick.ts";
import { maul } from "./maul.ts";
import { pounce } from "./pounce.ts";
import type { Clash, Script } from "./scene.ts";
import { trample } from "./trample.ts";

const SMALL = 0.55;

export function fight(clash: Clash): Script {
  const { hunter, prey } = clash;
  const small = unitOf(prey) < SMALL * unitOf(hunter);
  switch (hunter.species.style) {
    case "cat":
      return small ? pounce(clash) : clinch(clash);
    case "ape":
      return small ? maul(clash) : clinch(clash);
    case "tusker":
      return trample(clash);
    case "hoof":
      return kick(clash);
    case "dart":
      return unitOf(prey) < 1.5 * unitOf(hunter) ? pounce(clash) : dart(clash);
  }
}

export interface Tale {
  refuge?: Spot | undefined;
  defiant?: boolean;
}

export function* battle(clash: Clash, { refuge, defiant = false }: Tale): Script {
  if (refuge) yield* chase(clash, refuge);
  if (defiant) yield* defy(clash);
  const near = refuge || defiant ? { hurry: 0, chased: !defiant } : {};
  yield* fight({ ...clash, ...near });
}
