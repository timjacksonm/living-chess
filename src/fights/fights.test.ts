import * as THREE from "three/webgpu";
import { describe, expect, it } from "vitest";
import { FEET } from "../animals/species.ts";
import { type Kind, DT, KINDS, SPECIES, beastOn, bumpy } from "../animals/testing.ts";
import { createBlood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";
import { type Noise, VOICES } from "../sound/noises.ts";
import type { Beast } from "../animals/beast.ts";
import { hasRoom } from "./defy.ts";
import { battle } from "./index.ts";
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
const TIPS = { hindL: "toes_L", foreL: "fingers_L", hindR: "toes_R", foreR: "fingers_R" };
const SETTLED = 0.2;
const LIMP = 0.3;
const kinds = Object.keys(KINDS) as Kind[];
const pairs = kinds.flatMap((hunter) => kinds.map((prey) => [hunter, prey] as const));

const outcomes = new Map<string, ReturnType<typeof stage>>();
function fought(...how: Parameters<typeof stage>) {
  const key = JSON.stringify(how);
  const outcome = outcomes.get(key) ?? stage(...how);
  outcomes.set(key, outcome);
  return outcome;
}

function stage(
  hunterKind: Kind,
  preyKind: Kind,
  { taken = true, dt = DT, far = 3.6, hurry = 0, turned = 0, tale = {}, touching = false } = {},
) {
  const hunter = beastOn(bumpy, { kind: hunterKind });
  const prey = beastOn(bumpy, { kind: preyKind });
  const square = { x: 1, z: 1 };
  const from = SMALL.has(hunterKind) ? { x: -1, z: 3 } : { x: 1, z: 1 + far };
  hunter.beast.put(from.x, from.z, Math.PI / 2 + turned, false);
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
  const clash = {
    hunter: hunter.beast,
    prey: prey.beast,
    square,
    board,
    blood,
    bury,
    hurry,
  };
  const way = new THREE.Vector3(square.x - from.x, 0, square.z - from.z).normalize();
  const script = battle(clash, tale);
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
  const tips = new Map<string, THREE.Vector3>();
  const turns = new Map<string, THREE.Quaternion>();
  let snap = 0;
  let spin = 0;
  let flung = 0;
  let missed = 0;
  let clung = 0;
  let farBite = 0;
  let bites = 0;
  const clinging = new Map<string, number>();
  const skin = { at: new THREE.Vector3(), normal: new THREE.Vector3() };
  const nearestOf = (beast: Beast, to: THREE.Vector3) => {
    if (beast.isDown())
      return Math.min(
        ...(["neck", "skull", "chest"] as const).map((point) =>
          beast.limp.point(point).distanceTo(to),
        ),
      );
    let nearest = Infinity;
    for (const part of ["trunk", "neck"] as const)
      for (let share = 0; share <= 1; share += 0.1)
        for (let around = -3; around <= 3; around += 0.5) {
          beast.touch(part, share, around, skin);
          nearest = Math.min(nearest, skin.at.distanceTo(to));
        }
    return nearest;
  };
  const watchTouch = (one: typeof hunter, other: typeof hunter) => {
    if (one.beast.isDown()) return;
    const unit = one.beast.species.size * one.beast.species.scale;
    for (const foot of ["foreL", "foreR"] as const) {
      const key = `${String(one === hunter)}${foot}`;
      const held = one.beast.act.paws[foot].weight > 0.3;
      const on = held && nearestOf(other.beast, one.beast.at(TIPS[foot], joint)) < 0.1 * unit;
      const past = on ? (clinging.get(key) ?? 0) + dt : 0;
      clinging.set(key, past);
      clung = Math.max(clung, past);
    }
  };
  const angle = (beast: Beast, side: "L" | "R") => {
    const [elbow, wrist, tip] = ["forearm", "hand", "fingers"].map((bone) =>
      beast.at(`${bone}_${side}`, new THREE.Vector3()),
    ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    return tip.sub(wrist).angleTo(wrist.sub(elbow));
  };
  const watchBlows = ({ beast, heard }: typeof hunter) => {
    const now = heard.filter(({ noise }) => noise === "crack").length;
    if (now === (blows.get(beast) ?? 0)) return;
    blows.set(beast, now);
    for (const side of ["L", "R"] as const)
      if (beast.act.paws[side === "L" ? "foreL" : "foreR"].weight > 0.9) {
        landed += 1;
        crooked = Math.max(crooked, angle(beast, side));
      }
  };
  const watchBites = () => {
    const now = hunter.heard.filter(({ noise }) => noise === "bite").length;
    if (now === bites) return;
    bites = now;
    const unit = hunter.beast.species.size * hunter.beast.species.scale;
    farBite = Math.max(farBite, nearestOf(prey.beast, hunter.beast.mouth(joint)) / unit);
  };
  const blows = new Map<Beast, number>();
  let crooked = 0;
  let landed = 0;
  let retreat = 0;
  let recoil = 0;
  let caught = Infinity;
  const watchLimbs = ({ beast, bones, group }: typeof hunter) => {
    if (beast.isDown() || seconds < SETTLED) return;
    const unit = beast.species.size * beast.species.scale;
    beast.at("hips", body);
    for (const foot of FEET) {
      const { at, weight } = beast.act.paws[foot];
      beast.at(TIPS[foot], joint);
      if (weight > 0.95) missed = Math.max(missed, joint.distanceTo(at) / unit);
      joint.sub(body);
      const key = `${String(beast === hunter.beast)}${foot}`;
      const before = tips.get(key);
      if (before) snap = Math.max(snap, before.distanceTo(joint) / dt / unit);
      tips.set(key, joint.clone());
    }
    group.updateMatrixWorld(true);
    for (const side of ["L", "R"] as const) {
      const { lined } = beast.act.paws[side === "L" ? "foreL" : "foreR"];
      const crook = `${String(beast === hunter.beast)}elbow${side}`;
      const elbow = beast.at(`forearm_${side}`, new THREE.Vector3());
      elbow.sub(beast.at(`humerus_${side}`, joint));
      const last = tips.get(crook);
      if (last && lined > 0) flung = Math.max(flung, last.distanceTo(elbow) / dt / unit);
      tips.set(crook, elbow);
      for (const part of ["forearm", "hand", "fingers"]) {
        const key = `${String(beast === hunter.beast)}${part}${side}`;
        const turn = bones.get(`${part}_${side}`)!.getWorldQuaternion(new THREE.Quaternion());
        const before = turns.get(key);
        if (before && lined > 0) spin = Math.max(spin, before.angleTo(turn) / dt);
        turns.set(key, turn);
      }
    }
  };
  script.next();
  while (seconds < 40) {
    seconds += dt;
    if (script.next(dt).done) break;
    for (const grave of graves) grave.next(dt);
    hunter.beast.update(dt);
    prey.beast.update(dt);
    watchLimbs(hunter);
    watchLimbs(prey);
    watchBlows(hunter);
    watchBlows(prey);
    if (touching) {
      watchTouch(hunter, prey);
      watchTouch(prey, hunter);
      watchBites();
    }
    const beyond = ({ beast }: typeof hunter, point: typeof square) =>
      beast
        .spot(body)
        .sub(new THREE.Vector3(point.x, 0, point.z))
        .setY(0)
        .dot(way);
    recoil = Math.max(recoil, -beyond(hunter, from));
    if (!prey.beast.isDown()) retreat = Math.max(retreat, beyond(prey, square));
    bow = Math.min(bow, hunter.beast.act.nod, prey.beast.act.nod);
    hunter.beast.at("hips", hips);
    lowest = Math.min(lowest, hips.y - bumpy(hips.x, hips.z));
    if (!Number.isNaN(last.x)) quickest = Math.max(quickest, hips.distanceTo(last) / dt);
    last.copy(hips);
    if (!prey.beast.isDown()) continue;
    caught = Math.min(caught, seconds);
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
  return {
    hunter,
    prey,
    seconds,
    lowest,
    quickest,
    jolt,
    bow,
    rest,
    square,
    buriedBy,
    astray,
    snap,
    spin,
    flung,
    missed,
    clung,
    farBite,
    crooked,
    landed,
    caught,
    retreat,
    recoil,
  };
}

const SPINNING = 55;
const FLUNG = 22;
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
    expect(astray / long).toBeLessThan(0.34);
  });

  it.each(pairs)("between the %s and the %s keeps every limb where it belongs", (one, other) => {
    const { snap, spin, flung, missed } = fought(one, other);
    expect(flung).toBeLessThan(FLUNG);
    expect(spin).toBeLessThan(SPINNING);
    expect(snap).toBeLessThan(SMALL.has(one) ? 31 : 25);
    expect(missed).toBeLessThan(SMALL.has(one) ? 0.68 : 0.42);
  });

  it.each(kinds)("of the %s lands every blow with a straight limb", { timeout: 20000 }, (one) => {
    for (const other of kinds)
      for (const tale of [{}, { defiant: true }]) {
        const { crooked, landed } = fought(one, other, { tale });
        expect(crooked).toBeLessThan(0.12);
        if (!("defiant" in tale) && ["hoof", "tusker", "ape"].includes(SPECIES[one].style))
          expect(landed).toBeGreaterThan(0);
      }
  });

  const clawed = pairs.filter(([one]) => ["cat", "ape"].includes(SPECIES[one].style));
  it.each(clawed)("between the %s and the %s has only jaws that hold on", (one, other) => {
    for (const tale of [{}, { defiant: true }, { refuge: { x: 2.2, z: -2 } }]) {
      const { clung, farBite } = fought(one, other, { tale, touching: true });
      expect(clung).toBeLessThan("refuge" in tale ? 0.24 : 0.16);
      expect(farBite).toBeLessThan(0.3);
    }
  });

  it.each(kinds)("of a lioness and a %s across the board is over in a flash", (other) => {
    const hurry = SPECIES.lioness.gait.dash;
    const { caught, quickest, rest, square, snap, missed } = fought("lioness", other, {
      far: 14,
      hurry,
    });
    expect(caught).toBeLessThan(SMALL.has(other) ? 3.2 : 5.4);
    expect(quickest).toBeGreaterThan(6);
    expect(quickest).toBeLessThan(14);
    expect(Math.hypot(rest.x - square.x, rest.z - square.z)).toBeLessThan(1.6);
    expect(snap).toBeLessThan(25);
    expect(missed).toBeLessThan(0.42);
  });

  it.each(["lioness", "mandrill"] as const)(
    "of a %s that must turn around first ends well",
    (one) => {
      const hurry = SPECIES[one].gait.dash;
      for (const other of ["meerkat", "okapi", "elephant"] as const) {
        const outcome = fought(one, other, { far: 11.3, hurry, turned: Math.PI });
        const { seconds, quickest, rest, square, missed } = outcome;
        expect(seconds).toBeLessThan(14);
        expect(quickest).toBeLessThan(14);
        expect(Math.hypot(rest.x - square.x, rest.z - square.z)).toBeLessThan(1.6);
        expect(missed).toBeLessThan(0.42);
      }
    },
  );

  it.each(pairs)("between the %s and the %s can be a chase", (one, other) => {
    const refuge = { x: 2.2, z: -2 };
    const outcome = fought(one, other, { tale: { refuge } });
    const { prey, seconds, lowest, quickest, square, snap, missed } = outcome;
    const lies = prey.beast.limp.point("mid");
    expect(seconds).toBeLessThan(19);
    expect(lowest).toBeGreaterThan(0);
    expect(quickest).toBeLessThan(14);
    expect(snap).toBeLessThan(SMALL.has(one) ? 31 : 25);
    expect(missed).toBeLessThan(SMALL.has(one) ? 0.68 : 0.46);
    expect(Math.hypot(lies.x - refuge.x, lies.z - refuge.z)).toBeLessThan(
      ["cat", "ape"].includes(SPECIES[one].style) && SMALL.has(other) ? 1 : 2.4,
    );
    expect(Math.hypot(lies.x - square.x, lies.z - square.z)).toBeGreaterThan(1.7);
  });

  it.each(pairs)("between the %s and the %s can begin with the prey's blow", (one, other) => {
    const outcome = fought(one, other, { tale: { defiant: true } });
    const { hunter, seconds, lowest, quickest, rest, square, snap, spin, flung, missed } = outcome;
    expect(flung).toBeLessThan(FLUNG);
    expect(spin).toBeLessThan(SPINNING);
    expect(seconds).toBeLessThan(19);
    expect(lowest).toBeGreaterThan(0);
    expect(quickest).toBeLessThan(14);
    expect(snap).toBeLessThan(SMALL.has(one) || SMALL.has(other) ? 31 : 25);
    expect(missed).toBeLessThan(SMALL.has(one) ? 0.68 : 0.46);
    expect(Math.hypot(rest.x - square.x, rest.z - square.z)).toBeLessThan(2.4);
    expect(hunter.beast.animal.wear.stains[1].w).toBeGreaterThan(0);
  });

  it.each(pairs)(
    "between the %s and the %s needs no more ground when they start close",
    (one, other) => {
      for (const far of SMALL.has(one) ? [2.83] : one === "okapi" ? [1.41, 2.83] : [2, 2.83]) {
        const refuge = { x: 2.2, z: -2 };
        for (const tale of [{ defiant: true }, { refuge }]) {
          const { retreat, recoil, snap, missed, seconds } = fought(one, other, { far, tale });
          if (tale.defiant) expect(retreat).toBeLessThan(0.55);
          expect(recoil).toBeLessThan(0.4);
          expect(snap).toBeLessThan(31);
          expect(missed).toBeLessThan(SMALL.has(one) ? 0.68 : 0.46);
          expect(seconds).toBeLessThan(19);
        }
      }
    },
  );

  it("begins with the prey's blow only where there is room for a charge", () => {
    const roomy = (one: Kind, other: Kind, far: number) => {
      const [hunter, prey] = [one, other].map((kind) => beastOn(bumpy, { kind }).beast) as [
        Beast,
        Beast,
      ];
      hunter.put(0, 0, 0, false);
      prey.put(far, 0, 0, true);
      return hasRoom(hunter, prey);
    };
    for (const [one, other] of pairs) expect(roomy(one, other, 4), `${one} ${other}`).toBe(true);
    for (const big of ["lion", "lioness", "elephant"] as const) {
      expect(roomy("lioness", big, 2)).toBe(false);
      expect(roomy("okapi", big, 1.41)).toBe(false);
    }
    expect(roomy("lioness", "meerkat", 2)).toBe(true);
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
