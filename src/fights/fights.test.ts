import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { type Kind, DT, KINDS, beastOn, bumpy } from "../animals/testing.ts";
import { createBlood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import { type Noise, VOICES } from "../sound/noises.ts";
import { fight } from "./index.ts";
import { type Script, buried } from "./scene.ts";

const JOINTS = [
  "hips",
  "chest",
  "head",
  "tibia_L",
  "tibia_R",
  "foot_L",
  "foot_R",
  "toes_L",
  "toes_R",
  "forearm_L",
  "forearm_R",
  "hand_L",
  "hand_R",
  "fingers_L",
  "fingers_R",
];
const LIMP = 0.3;
const kinds = Object.keys(KINDS) as Kind[];
const pairs = kinds.flatMap((hunter) => kinds.map((prey) => [hunter, prey] as const));

function fought(hunterKind: Kind, preyKind: Kind, { taken = true, dt = DT } = {}) {
  const hunter = beastOn(bumpy, { kind: hunterKind });
  const prey = beastOn(bumpy, { kind: preyKind });
  const square = { x: 1, z: 1 };
  const from = SMALL.has(hunterKind) ? { x: -1, z: 3 } : { x: 1, z: 4.6 };
  hunter.beast.put(from.x, from.z, Math.PI / 2, false);
  prey.beast.put(square.x, square.z, -Math.PI / 2, true);
  const board = {
    heightAt: bumpy,
    step: () => undefined,
    bleed: () => undefined,
  } as unknown as BoardView;
  const blood = createBlood(board);
  const graves: Script[] = [];
  const bury = () => {
    if (taken && graves.length === 0) graves.push(buried(prey.beast, board));
    return taken;
  };
  const script = fight({ hunter: hunter.beast, prey: prey.beast, square, board, blood, bury });
  const hips = new THREE.Vector3();
  const last = new THREE.Vector3(NaN);
  const body = new THREE.Vector3();
  const lying = new THREE.Vector3(NaN);
  let seconds = 0;
  let lowest = Infinity;
  let quickest = 0;
  let jolt = 0;
  let bow = 0;
  let down = 0;
  let buriedBy = 0;
  let astray = 0;
  const joint = new THREE.Vector3();
  script.next();
  while (seconds < 40) {
    seconds += dt;
    if (script.next(dt).done) break;
    for (const grave of graves) grave.next(dt);
    hunter.beast.update(dt);
    prey.beast.update(dt);
    bow = Math.min(bow, hunter.beast.act.nod, prey.beast.act.nod);
    hunter.beast.at("hips", hips);
    lowest = Math.min(lowest, hips.y - bumpy(hips.x, hips.z));
    if (!Number.isNaN(last.x)) quickest = Math.max(quickest, hips.distanceTo(last) / dt);
    last.copy(hips);
    if (!prey.beast.isDown()) continue;
    body.copy(prey.beast.limp.point("hips"));
    if (!Number.isNaN(lying.x)) jolt = Math.max(jolt, body.distanceTo(lying) / dt);
    lying.copy(body);
    down += dt;
    if (down < LIMP) continue;
    prey.group.updateMatrixWorld(true);
    for (const name of JOINTS) {
      prey.bones.get(name)!.getWorldPosition(joint);
      joint.y += prey.beast.act.sink;
      buriedBy = Math.max(buriedBy, bumpy(joint.x, joint.z) - joint.y);
      if (name === "hips") astray = Math.max(astray, joint.distanceTo(body));
    }
  }
  bury();
  const rest = hunter.beast.spot(new THREE.Vector3());
  return { hunter, prey, seconds, lowest, quickest, jolt, bow, rest, square, buriedBy, astray };
}

const SMALL = new Set<Kind>(["meerkat", "mongoose"]);

const falls = ({ prey }: Pick<ReturnType<typeof fought>, "prey">) =>
  prey.heard.filter(({ noise }) => noise === "fall").length;

describe("a fight", () => {
  it.each(pairs)("between the %s and the %s has a winner standing by the body", (one, other) => {
    const { hunter, prey, seconds, lowest, quickest, jolt, rest, square } = fought(one, other);
    expect(seconds).toBeLessThan(14);
    expect(prey.beast.isDown()).toBe(true);
    expect(hunter.beast.isDown()).toBe(false);
    expect(Math.hypot(rest.x - square.x, rest.z - square.z)).toBeLessThan(1.6);
    expect(lowest).toBeGreaterThan(0);
    expect(quickest).toBeLessThan(14);
    expect(jolt).toBeLessThan(14);
    expect(Object.values(hunter.beast.act.paws).every((paw) => paw.weight === 0)).toBe(true);
    expect(hunter.beast.act.air).toBe(0);
  });

  it.each(pairs)("between the %s and the %s leaves a whole body on the ground", (one, other) => {
    const { prey, buriedBy, astray } = fought(one, other);
    const long = prey.beast.species.size * prey.beast.species.scale;
    expect(buriedBy / long).toBeLessThan(0.14);
    expect(astray / long).toBeLessThan(0.32);
  });

  it.each(pairs)("between the %s and the %s can be heard", (one, other) => {
    const { hunter, prey } = fought(one, other);
    const count = (heard: readonly { noise: Noise }[], noise: Noise) =>
      heard.filter((sound) => sound.noise === noise).length;
    const voice = VOICES[prey.beast.species.style];
    expect(count(prey.heard, voice.scream)).toBeGreaterThan(0);
    expect(count(hunter.heard, VOICES[hunter.beast.species.style].threat)).toBeGreaterThan(0);
    expect(count(hunter.heard, "bite") + count(hunter.heard, "crack")).toBeGreaterThan(0);
    expect(falls({ prey })).toBeGreaterThan(0);
    expect(falls({ prey })).toBeLessThan(7);
  });

  it.each(["mongoose", "lioness", "okapi", "elephant", "mandrill"] as const)(
    "of the %s looks the same on slow and fast screens",
    (killer) => {
      const [slow, usual, fast] = [1 / 30, DT, 1 / 144].map((dt) =>
        fought(killer, "okapi", { dt }),
      );
      for (const other of [slow!, fast!]) {
        expect(Math.abs(other.seconds - usual!.seconds)).toBeLessThan(0.6);
        expect(Math.abs(other.bow - usual!.bow)).toBeLessThan(0.12);
        expect(other.quickest).toBeLessThan(14);
        expect(Math.abs(falls(other) - falls(usual!))).toBeLessThan(2);
      }
    },
  );

  it("lets a heavy body thump once, however fast the screen", () => {
    for (const dt of [DT, 1 / 144, 1 / 240])
      expect(falls(fought("lion", "lioness", { dt }))).toBe(1);
  });

  it.each(kinds)("leaves the king lying where the %s killed him", (killer) => {
    const { hunter, prey, lowest, quickest, rest, square } = fought(killer, "lion", {
      taken: false,
    });
    expect(prey.beast.isDown()).toBe(true);
    expect(prey.beast.act.sink).toBe(0);
    expect(hunter.beast.act.air).toBe(0);
    expect(Object.values(hunter.beast.act.paws).every((paw) => paw.weight === 0)).toBe(true);
    expect(lowest).toBeGreaterThan(0);
    expect(quickest).toBeLessThan(14);
    expect(Math.hypot(rest.x - square.x, rest.z - square.z)).toBeLessThan(2.4);
  });
});
