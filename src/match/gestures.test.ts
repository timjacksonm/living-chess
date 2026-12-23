import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { createMood } from "../animals/act.ts";
import { type Kind, DT, SPECIES, beastOn, run } from "../animals/testing.ts";
import type { PieceKind } from "../chess/rules.ts";
import { compose, habitsOf, moveOf, tauntOf } from "./gestures.ts";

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

describe("the taunt", () => {
  it.each(PIECES)("of the %s has every habit once, whoever's turn it is", (piece) => {
    const { style } = SPECIES[CAST[piece]];
    const first = tauntOf(piece, "white", style, 0);
    expect(new Set(first.map(moveOf)).size).toBe(first.length);
    for (const habit of habitsOf(piece, "white"))
      expect(first.map(moveOf)).toContain(moveOf(habit));
    for (const turn of [1, 2, 9]) {
      const later = tauntOf(piece, "white", style, turn);
      expect(new Set(later)).toEqual(new Set(first));
    }
    expect(tauntOf(piece, "white", style, 1)[0]).not.toBe(first[0]);
  });
});

describe("the idle habits", () => {
  it("give every piece at least four of its own", () => {
    for (const piece of PIECES) expect(habitsOf(piece, "white").length).toBeGreaterThan(3);
    const habits = PIECES.flatMap((piece) => habitsOf(piece, "white"));
    const shared = habits.filter((habit, i) => habits.indexOf(habit) !== i);
    expect(shared.length).toBeLessThan(2);
  });

  it.each(PIECES)("of the %s move smoothly and keep its paws above the ground", (piece) => {
    const { style } = SPECIES[CAST[piece]];
    for (const habit of new Set([
      ...habitsOf(piece, "white"),
      ...tauntOf(piece, "white", style, 0),
    ]))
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

  it("of the mandrill scratches its own chest with a straight wrist", () => {
    const [scratch] = habitsOf("bishop", "white");
    for (const way of [-1, 1] as const) {
      const { beast } = beastOn(() => 0, { kind: "mandrill" });
      beast.put(0, 0, 0, true);
      beast.stand(false);
      run(beast, 1.5);
      const side = way > 0 ? "R" : "L";
      const unit = beast.species.size * beast.species.scale;
      const [elbow, wrist, tip, chest] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
      ];
      const high: number[] = [];
      for (let past = 0; past < scratch!.seconds; past += DT) {
        const share = past / scratch!.seconds;
        Object.assign(beast.mood, createMood());
        scratch!.show(share, beast.mood, beast, way);
        beast.update(DT);
        if (share < 0.2 || share > 0.8) continue;
        beast.at(`forearm_${side}`, elbow);
        beast.at(`hand_${side}`, wrist);
        beast.at(`fingers_${side}`, tip);
        beast.at("chest", chest);
        high.push(tip.y);
        expect(tip.distanceTo(chest) / unit).toBeLessThan(0.55);
        expect(tip.x).toBeGreaterThan(chest.x);
        expect(elbow.z * way).toBeGreaterThan(tip.z * way);
        expect(tip.sub(wrist).angleTo(wrist.sub(elbow))).toBeLessThan(0.12);
      }
      const strokes = high.filter((y, i) => y < (high[i - 1] ?? y) && y <= (high[i + 1] ?? y));
      expect(strokes.length).toBeGreaterThan(5);
    }
  });
});
