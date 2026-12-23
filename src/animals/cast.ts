import { type Breed, createAnimal, createBreed } from "./animal.ts";
import type { Surroundings } from "./coat.ts";
import { type Beast, type Ground, type Temper, createBeast } from "./beast.ts";
import { type AnimalModel, loadAnimal } from "./model.ts";
import type { Ears } from "../sound/noises.ts";
import {
  type Species,
  elephant,
  lion,
  lioness,
  mandrill,
  meerkat,
  mongoose,
  okapi,
} from "./species.ts";

const BREEDS = {
  pride_lion: lion,
  outcast_lion: lion,
  pride_lioness: lioness,
  outcast_lioness: lioness,
  pride_mandrill: mandrill,
  outcast_mandrill: mandrill,
  pride_elephant: elephant,
  outcast_elephant: elephant,
  pride_okapi: okapi,
  outcast_okapi: okapi,
  pride_meerkat: meerkat,
  outcast_mongoose: mongoose,
} satisfies Record<string, Species>;
export type BreedName = keyof typeof BREEDS;

const TEMPERS: Record<"pride" | "outcast", Omit<Temper, "phase">> = {
  pride: { crouch: 0, headDrop: 0, voice: 1 },
  outcast: { crouch: 1, headDrop: 0.3, voice: 0.91 },
};

export interface Cast {
  make: (name: BreedName, phase: number) => Beast;
}

export type Models = ReadonlyMap<BreedName, AnimalModel>;

export async function loadModels(
  base: string,
  onProgress: (share: number) => void,
): Promise<Models> {
  const names = Object.keys(BREEDS) as BreedName[];
  let done = 0;
  const arrived = () => {
    done += 1;
    onProgress(done / (names.length * 3));
  };
  return new Map(
    await Promise.all(
      names.map(async (name) => [name, await loadAnimal(base, name, arrived)] as const),
    ),
  );
}

export function createCast(models: Models, around: Surroundings, ground: Ground, ears: Ears): Cast {
  const breeds = new Map<BreedName, Breed>();
  for (const [name, model] of models) breeds.set(name, createBreed(BREEDS[name], model, around));
  return {
    make: (name, phase) => {
      const breed = breeds.get(name);
      if (!breed) throw new Error(`no ${name} was loaded`);
      const side = name.startsWith("pride") ? "pride" : "outcast";
      const temper = { ...TEMPERS[side], phase };
      return createBeast(createAnimal(breed), breed.species, ground, temper, ears);
    },
  };
}
