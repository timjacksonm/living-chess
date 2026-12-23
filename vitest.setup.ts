import { beforeEach } from "vitest";
import { seeded } from "./src/themes/jungle/seeded.ts";

const luck = Number(process.env.LUCK ?? 1);

beforeEach(() => {
  Math.random = seeded(luck * 7919);
});
