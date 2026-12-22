import { type Breed, createAnimal, createBreed } from "./animal.ts";
import type { Surroundings } from "./coat.ts";
import { type Beast, type Ground, type Temper, createBeast } from "./beast.ts";
import { loadAnimal } from "./model.ts";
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
  pride: { crouch: 0, headDrop: 0 },
  outcast: { crouch: 1, headDrop: 0.3 },
};

export interface Cast {
  make: (name: BreedName, phase: number) => Beast;
}

export async function loadCast(
  base: string,
  around: Surroundings,
  ground: Ground,
  onProgress: (share: number) => void,
): Promise<Cast> {
  const names = Object.keys(BREEDS) as BreedName[];
  let done = 0;
  const arrived = () => {
    done += 1;
    onProgress(done / (names.length * 3));
  };
  const breeds = new Map<BreedName, Breed>(
    await Promise.all(
      names.map(async (name): Promise<[BreedName, Breed]> => {
        const model = await loadAnimal(base, name, arrived);
        return [name, createBreed(BREEDS[name], model, around)];
      }),
    ),
  );
  return {
    make: (name, phase) => {
      const breed = breeds.get(name);
      if (!breed) throw new Error(`no ${name} was loaded`);
      const side = name.startsWith("pride") ? "pride" : "outcast";
      return createBeast(createAnimal(breed), breed.species, ground, { ...TEMPERS[side], phase });
    },
  };
}
