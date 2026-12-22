import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { createMood } from "../animals/act.ts";
import { type Kind, DT, SPECIES, beastOn } from "../animals/testing.ts";
import type { PieceKind } from "../chess/rules.ts";
import { DRYING, PRIDE, compose, habitsOf } from "./gestures.ts";

const CAST: Record<PieceKind, Kind> = {
  king: "lion",
  queen: "lioness",
  rook: "elephant",
  bishop: "mandrill",
  knight: "okapi",
  pawn: "meerkat",
};
const PIECES = Object.keys(CAST) as PieceKind[];
const TIPS = ["fingers_L", "fingers_R", "toes_L", "toes_R"];

describe("the idle habits", () => {
  it("give every piece at least four of its own", () => {
    for (const piece of PIECES) expect(habitsOf(piece, "white").length).toBeGreaterThan(3);
    const habits = PIECES.flatMap((piece) => habitsOf(piece, "white"));
    const shared = habits.filter((habit, i) => habits.indexOf(habit) !== i);
    expect(shared.length).toBeLessThan(2);
  });

  it.each(PIECES)("of the %s move smoothly and keep its paws above the ground", (piece) => {
    const { style } = SPECIES[CAST[piece]];
    for (const habit of [...habitsOf(piece, "white"), PRIDE[style], DRYING[style]])
      for (const way of [-1, 1] as const) {
        const { beast } = beastOn(() => 0, { kind: CAST[piece] });
        beast.put(0, 0, 0, true);
        beast.stand(habit.upright === true);
        const unit = beast.species.size * beast.species.scale;
        const at = new THREE.Vector3();
        const last = new Map<string, THREE.Vector3>();
        let quickest = 0;
        let lowest = Infinity;
        for (let past = -0.5; past < habit.seconds + 0.6; past += DT) {
          Object.assign(beast.mood, createMood());
          if (past < habit.seconds)
            habit.show(Math.max(0, past / habit.seconds), beast.mood, beast, way);
          else compose(beast);
          beast.update(DT);
          for (const name of [...TIPS, "head"]) {
            beast.at(name, at);
            const before = last.get(name);
            if (before && past > 0.4)
              quickest = Math.max(quickest, before.distanceTo(at) / DT / unit);
            last.set(name, at.clone());
            lowest = Math.min(lowest, at.y / unit);
          }
        }
        expect(quickest).toBeLessThan(6);
        expect(lowest).toBeGreaterThan(-0.02);
        expect(Object.values(beast.act.paws).every(({ weight }) => weight === 0)).toBe(true);
      }
  });
});
