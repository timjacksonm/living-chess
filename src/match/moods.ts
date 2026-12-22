import * as THREE from "three/webgpu";
import { FEELINGS, type Mood, createMood } from "../animals/act.ts";
import type { Beast } from "../animals/beast.ts";
import { between, ease, turnBetween } from "../animals/blend.ts";
import type { Style } from "../animals/species.ts";
import { squareCenter } from "../board/squares.ts";
import { attackersOf, threats } from "../chess/attacks.ts";
import type { Position, Side } from "../chess/rules.ts";
import { headingTo } from "../fights/scene.ts";
import type { Call } from "../sound/noises.ts";
import { type Actor, type Troupe, frontOf } from "./troupe.ts";

export type Feeling = "calm" | "afraid" | "hunting" | "cornered" | "proud" | "beaten";

interface Gesture {
  seconds: number;
  call?: Call;
  show: (share: number, into: Mood) => void;
}

interface Mind {
  feeling: Feeling;
  focus: number | null;
  now: Mood;
  gesture: Gesture | null;
  past: number;
  wait: number;
  jolt: number;
  creep: "out" | "held" | "back" | null;
}

export interface Moods {
  read: (position: Position) => void;
  finish: (winner: Side) => void;
  startle: (x: number, z: number) => void;
  boast: (actor: Actor, great: boolean) => void;
  focusOf: (actor: Actor) => Actor | undefined;
  feelingOf: (actor: Actor) => Feeling;
  update: (dt: number) => void;
}

const wave = (share: number) => Math.sin(Math.PI * share);
const held = (share: number) => between(0, 0.25, share) * (1 - between(0.75, 1, share));
const gesture = (seconds: number, show: Gesture["show"], call?: Call): Gesture => ({
  seconds,
  show,
  ...(call && { call }),
});

const YAWN = gesture(2.8, (t, into) => {
  into.gape += 0.95 * between(0.1, 0.4, t) * (1 - between(0.62, 0.85, t));
  into.nod += 0.32 * wave(t);
});
const SHAKE = gesture(1.1, (t, into) => {
  into.turn += Math.sin(t * 34) * 0.24 * wave(t);
  into.lean += Math.sin(t * 34 + 1) * 0.03 * wave(t);
});
const glance = (way: number) =>
  gesture(2.6, (t, into) => {
    into.turn += 0.75 * way * held(t);
    into.nod += 0.12 * held(t);
  });
const nudge = (way: number) =>
  gesture(
    2.2,
    (t, into) => {
      into.turn += 1.05 * way * held(t);
      into.nod -= 0.12 * held(t);
      into.lean -= (0.05 + 0.03 * Math.sin(t * 16)) * way * held(t);
    },
    "mutter",
  );
const GROWL = gesture(
  2,
  (t, into) => {
    into.snarl += held(t);
    into.gape += (0.42 + 0.04 * Math.sin(t * 60)) * held(t);
    into.nod -= 0.18 * held(t);
    into.low += 0.2 * held(t);
  },
  "mutter",
);
const HISS = gesture(
  1.4,
  (t, into) => {
    into.snarl += held(t);
    into.gape += 0.85 * held(t);
    into.arch += 0.35 * wave(t);
    into.tail += 0.6 * wave(t);
  },
  "threat",
);
const SNIFF = gesture(
  3.4,
  (t, into) => {
    into.trunk += 0.6 * held(t);
    into.turn += 0.3 * Math.sin(t * 7) * held(t);
  },
  "mutter",
);
const FLAP = gesture(2, (t, into) => {
  into.snarl += Math.sin(t * Math.PI * 3) ** 2 * 0.8;
});
const TRUMPET = gesture(
  2.4,
  (t, into) => {
    into.trunk += held(t);
    into.snarl += held(t);
    into.gape += 0.7 * held(t);
    into.nod += 0.35 * held(t);
    into.pitch += 0.05 * held(t);
  },
  "boast",
);
const BOB = gesture(
  1.6,
  (t, into) => {
    into.nod += 0.32 * Math.sin(t * Math.PI * 5) * wave(t);
    into.gape += 0.6 * held(t);
    into.snarl += held(t);
  },
  "threat",
);
const TOSS = gesture(
  1.5,
  (t, into) => {
    into.nod += 0.5 * Math.sin(t * Math.PI * 3) * wave(t);
    into.gape += 0.25 * wave(t);
    into.tail += 0.5 * wave(t);
  },
  "alarm",
);
const WRIGGLE = gesture(
  0.9,
  (t, into) => {
    into.wiggle += wave(t);
    into.low += 0.25 * wave(t);
  },
  "mutter",
);

const CALM: Record<Style, readonly Gesture[]> = {
  cat: [YAWN, SHAKE, glance(1), glance(-1)],
  ape: [YAWN, glance(1), glance(-1)],
  tusker: [SNIFF, FLAP, glance(0.6)],
  hoof: [TOSS, SHAKE, glance(1), glance(-1)],
  dart: [glance(1), glance(-1), glance(1.2), SHAKE],
};
const CROSS: Record<Style, readonly [Gesture, ...Gesture[]]> = {
  cat: [GROWL, HISS],
  ape: [BOB, YAWN],
  tusker: [TRUMPET, FLAP],
  hoof: [TOSS],
  dart: [HISS],
};

const COWER: Record<Style, Partial<Mood>> = {
  cat: { low: 0.95, nod: -0.2, arch: 0.12, tail: -0.2 },
  ape: { low: 0.95, nod: -0.25, arch: 0.3 },
  tusker: { low: 0.32, nod: -0.3, pitch: -0.05, trunk: -0.55 },
  hoof: { low: 0.85, nod: -0.42, pitch: -0.05, tail: -0.3 },
  dart: { low: 0.55, arch: 0.8, nod: -0.1, tail: 1 },
};

const RIVAL = 3;
const NEAR = 5;
const CREEP = 0.3;
const SOCIAL = 0.25;
const pick = <T>(from: readonly T[]): T | undefined =>
  from[Math.floor(Math.random() * from.length)];

export function createMoods(troupe: Troupe, onStage: (actor: Actor) => boolean): Moods {
  const minds = new Map<Actor, Mind>();
  const wanted = createMood();
  const extra = createMood();
  let clock = 0;
  let hush = 0;

  const mindOf = (actor: Actor): Mind => {
    const known = minds.get(actor);
    if (known) return known;
    const mind: Mind = {
      feeling: "calm",
      focus: null,
      now: createMood(),
      gesture: null,
      past: 0,
      wait: 2 + Math.random() * 16,
      jolt: 0,
      creep: null,
    };
    minds.set(actor, mind);
    return mind;
  };

  const feel = (actor: Actor, feeling: Feeling, focus: number | null = null) => {
    const mind = mindOf(actor);
    mind.focus = focus;
    if (mind.feeling === feeling) return;
    mind.feeling = feeling;
    mind.wait = Math.min(mind.wait, 0.4 + Math.random() * 2);
  };

  const wants = ({ feeling }: Mind, { fright, style }: Beast["species"]) => {
    for (const name of FEELINGS) wanted[name] = 0;
    if (feeling === "afraid" || feeling === "cornered") {
      Object.assign(wanted, COWER[style]);
      wanted.gape = (fright.gape ?? 0) * 0.2;
      wanted.snarl = feeling === "cornered" ? 1 : 0.6;
    } else if (feeling === "hunting") {
      wanted.low = style === "tusker" ? 0.05 : 0.42;
      wanted.snarl = 0.3;
      wanted.tail = 0.15;
      wanted.nod = style === "hoof" || style === "tusker" ? -0.25 : -0.05;
    } else if (feeling === "proud") wanted.nod = 0.15;
    else if (feeling === "beaten") {
      wanted.low = 0.55;
      wanted.nod = -0.55;
    }
  };

  const rivalNear = (actor: Actor) =>
    troupe
      .actors()
      .some(
        (other) =>
          other.side !== actor.side &&
          other.beast.animal.group.position.distanceTo(actor.beast.animal.group.position) < RIVAL,
      );

  const sideOf = ({ beast }: Actor, other: Actor) => {
    const { position, rotation } = beast.animal.group;
    const towards = headingTo(position, other.beast.animal.group.position);
    return Math.sign(turnBetween(rotation.y, towards)) || 1;
  };

  const greet = (actor: Actor, mind: Mind): boolean => {
    const friend = troupe.actors().find((other) => {
      const beside = Math.abs(other.square - actor.square) === 1;
      const level = other.square >> 3 === actor.square >> 3;
      const { feeling, gesture: busy } = mindOf(other);
      return beside && level && other.side === actor.side && feeling === "calm" && !busy;
    });
    if (!friend) return false;
    mind.gesture = nudge(sideOf(actor, friend));
    Object.assign(mindOf(friend), { gesture: glance(sideOf(friend, actor)), past: -0.7 });
    return true;
  };

  const creep = ({ beast, ...post }: Actor, mind: Mind) => {
    if (beast.isWalking()) return;
    if (mind.creep === "out") {
      mind.creep = "held";
      mind.wait = 1.6 + Math.random() * 1.6;
      Object.assign(mind, { gesture: CROSS[beast.species.style][0], past: 0 });
    } else if (mind.creep === "held" && mind.wait < 0) {
      mind.creep = "back";
      const { x, z } = squareCenter(post.square);
      beast.walkTo(x, z, frontOf(post), 0.6);
    } else if (mind.creep === "back") {
      mind.creep = null;
      mind.wait = 5 + Math.random() * 9;
    }
  };

  const boast = (actor: Actor, great: boolean) => {
    const { style } = actor.beast.species;
    if (great && (style === "cat" || style === "tusker")) actor.beast.roar();
    else {
      hush = 0;
      Object.assign(mindOf(actor), { gesture: CROSS[style][0], past: 0 });
    }
  };

  const voice = (actor: Actor, { gesture: shown, feeling }: Mind) => {
    if (!shown?.call || hush > 0) return;
    const idle = feeling === "calm";
    hush = (idle ? 4 : 2) + Math.random() * 5;
    actor.beast.say(shown.call, idle ? 0.3 : 0.6);
  };

  const begin = (actor: Actor, mind: Mind) => {
    const { feeling } = mind;
    const { style } = actor.beast.species;
    mind.past = 0;
    mind.wait = 7 + Math.random() * 16;
    if (feeling === "beaten") return;
    if (feeling === "proud") {
      boast(actor, Math.random() < 0.6);
      return;
    }
    if (feeling === "hunting") {
      mind.wait = 4 + Math.random() * 6;
      const prey = mind.focus === null ? undefined : troupe.at(mind.focus);
      if (Math.random() < 0.5 && prey) {
        const home = squareCenter(actor.square);
        const there = squareCenter(prey.square);
        const far = Math.hypot(there.x - home.x, there.z - home.z);
        const by = CREEP / far;
        actor.beast.walkTo(
          home.x + (there.x - home.x) * by,
          home.z + (there.z - home.z) * by,
          undefined,
          0.6,
        );
        mind.creep = "out";
        return;
      }
      mind.gesture = style === "cat" || style === "dart" ? WRIGGLE : CROSS[style][0];
      return;
    }
    if (feeling === "calm") {
      if (Math.random() < SOCIAL && greet(actor, mind)) return;
      mind.gesture = pick(rivalNear(actor) && Math.random() < 0.6 ? CROSS[style] : CALM[style])!;
      return;
    }
    mind.wait = 2.5 + Math.random() * 4;
    mind.gesture = pick(CROSS[style])!;
  };

  return {
    read: (position) => {
      const nervous = threats(position);
      const feelings = new Map<number, [Feeling, number | null]>();
      for (const { square, kind } of nervous) {
        const hunters = attackersOf(position, square);
        feelings.set(square, [kind === "king" ? "cornered" : "afraid", hunters[0] ?? null]);
        for (const hunter of hunters)
          if (!feelings.has(hunter)) feelings.set(hunter, ["hunting", square]);
      }
      for (const actor of troupe.actors()) {
        const [feeling, focus] = feelings.get(actor.square) ?? ["calm", null];
        feel(actor, feeling, focus);
      }
    },
    finish: (winner) => {
      for (const actor of troupe.actors()) feel(actor, actor.side === winner ? "proud" : "beaten");
    },
    startle: (x, z) => {
      for (const actor of troupe.actors()) {
        if (onStage(actor)) continue;
        const at = actor.beast.animal.group.position;
        const far = Math.hypot(at.x - x, at.z - z);
        if (far > NEAR) continue;
        mindOf(actor).jolt = 1 - far / (NEAR * 1.3);
        actor.beast.perk();
      }
    },
    boast,
    focusOf: (actor) => {
      const focus = minds.get(actor)?.focus ?? null;
      const other = focus === null ? undefined : troupe.at(focus);
      return other === actor ? undefined : other;
    },
    feelingOf: (actor) => mindOf(actor).feeling,
    update: (dt) => {
      clock += dt;
      hush -= dt;
      const actors = troupe.actors();
      for (const [actor, mind] of minds) {
        if (actors.includes(actor)) continue;
        for (const name of FEELINGS) actor.beast.mood[name] *= Math.exp(-dt * 6);
        if (!actor.beast.animal.group.parent) minds.delete(actor);
        mind.gesture = null;
      }
      for (const actor of actors) {
        const { beast } = actor;
        const mind = mindOf(actor);
        const away = onStage(actor);
        if (away) {
          mind.gesture = mind.creep = null;
          mind.jolt = 0;
          for (const name of FEELINGS) wanted[name] = 0;
        } else {
          wants(mind, beast.species);
          beast.stand(mind.feeling !== "calm" && mind.feeling !== "proud");
          mind.wait -= dt;
          if (mind.creep) creep(actor, mind);
          else if (mind.wait < 0 && !beast.isWalking() && !mind.gesture) begin(actor, mind);
        }
        for (const name of FEELINGS) extra[name] = 0;
        if (mind.gesture) {
          if (mind.past <= 0 && mind.past + dt > 0) voice(actor, mind);
          mind.past += dt;
          const share = mind.past / mind.gesture.seconds;
          if (share < 1) mind.gesture.show(share, extra);
          else mind.gesture = null;
        }
        mind.jolt = Math.max(0, mind.jolt - dt * 1.1);
        extra.low += 0.6 * ease(mind.jolt);
        extra.nod += 0.25 * ease(mind.jolt);
        if (!away && (mind.feeling === "afraid" || mind.feeling === "cornered"))
          extra.lean += Math.sin(clock * 34) * 0.005;
        const follow = 1 - Math.exp(-dt * (away ? 9 : 3.2));
        for (const name of FEELINGS) {
          mind.now[name] += (wanted[name] - mind.now[name]) * follow;
          beast.mood[name] = mind.now[name] + extra[name];
        }
      }
    },
  };
}

export const gazeAt = ({ beast: { species, animal } }: Actor, out: THREE.Vector3) =>
  out.copy(animal.group.position).setY(species.scale * species.size * species.bulk.tall * 0.8);
