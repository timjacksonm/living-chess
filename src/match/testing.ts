import type { Beast } from "../animals/beast.ts";
import type { Cast } from "../animals/cast.ts";
import { type Kind, beastOn, bumpy } from "../animals/testing.ts";
import type { BoardView } from "../render/contracts.ts";

export const board = {
  heightAt: bumpy,
  step: () => undefined,
  bleed: () => undefined,
  setGlow: () => undefined,
  setControl: () => undefined,
} as unknown as BoardView;

export function casting(): { cast: Cast; made: Beast[] } {
  const made: Beast[] = [];
  return {
    made,
    cast: {
      make: (name) => {
        const { beast } = beastOn(bumpy, { kind: name.replace(/^\w+?_/, "") as Kind });
        made.push(beast);
        return beast;
      },
    },
  };
}
