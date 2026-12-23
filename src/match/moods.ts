import * as THREE from "three/webgpu";
import { FEELINGS, type Mood, createMood } from "../animals/act.ts";
import type { Beast } from "../animals/beast.ts";
import { ease, turnBetween } from "../animals/blend.ts";
import type { Style } from "../animals/species.ts";
import { squareCenter } from "../board/squares.ts";
import type { Skies } from "../render/contracts.ts";
import { attackersOf, threats } from "../chess/attacks.ts";
import type { PieceKind, Position, Side } from "../chess/rules.ts";
import { headingTo } from "../fights/scene.ts";
import {
  CROSS,
  DRYING,
  PRIDE,
  ROAR,
  compose,
  type Gesture,
  glance,
  habitsOf,
  moveOf,
  nudge,
  relax,
  tauntOf,
  type Way,
  WRIGGLE,
} from "./gestures.ts";
import { type Actor, type Troupe, frontOf } from "./troupe.ts";

export type Feeling = "calm" | "afraid" | "hunting" | "cornered" | "proud" | "beaten";

interface Mind {
  feeling: Feeling;
  focus: number | null;
  now: Mood;
  gesture: Gesture | null;
  last: Gesture | null;
  way: Way;
  tempo: number;
  letting: number;
  past: number;
  wait: number;
  jolt: number;
  creep: "out" | "held" | "back" | null;
  dripping: number;
  taunt: Gesture[] | null;
  lag: number;
}

export interface Moods {
  read: (position: Position) => void;
  finish: (winner: Side) => void;
  startle: (x: number, z: number) => void;
  boast: (actor: Actor, great: boolean) => void;
  taunt: (side: Side | null) => void;
  isTaunting: () => boolean;
  hush: () => void;
  focusOf: (actor: Actor) => Actor | undefined;
  feelingOf: (actor: Actor) => Feeling;
  update: (dt: number) => void;
}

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
const LETTING = 0.25;
const RISING = 0.5;
const DOWNPOUR = 0.6;
const DRIZZLE = 0.2;
const DRIPPING = 28;
const WET = 0.6;
const TAKEN = 1.5;
const SPREAD = 0.14;
const BESIDE = 4.5;
const FLINCH = 1;
const CHORUS = 0.3;
const firstWait = () => 2 + Math.random() * 16;
const pick = (from: readonly Gesture[]) => from[Math.floor(Math.random() * from.length)];

export function createMoods(
  troupe: Troupe,
  onStage: (actor: Actor) => boolean,
  skies: Skies,
): Moods {
  const minds = new Map<Actor, Mind>();
  const wanted = createMood();
  const extra = createMood();
  let clock = 0;
  let hush = 0;
  let chorus = 0;
  let soaked = false;
  let round = 0;
  let flinch: { side: Side; wait: number } | null = null;

  const mindOf = (actor: Actor): Mind => {
    const known = minds.get(actor);
    if (known) return known;
    const mind: Mind = {
      feeling: "calm",
      focus: null,
      now: createMood(),
      gesture: null,
      last: null,
      way: 1,
      tempo: 1,
      letting: 0,
      past: 0,
      wait: firstWait(),
      jolt: 0,
      creep: null,
      dripping: Infinity,
      taunt: null,
      lag: 0,
    };
    minds.set(actor, mind);
    return mind;
  };

  const make = (mind: Mind, shown: Gesture, past = shown.upright ? -RISING : 0) => {
    mind.gesture = mind.last = shown;
    mind.way = Math.random() < 0.5 ? 1 : -1;
    mind.tempo = 0.85 + Math.random() * 0.35;
    mind.past = past;
  };
  const stop = (mind: Mind) => {
    if (mind.gesture) mind.letting = LETTING;
    mind.gesture = null;
  };
  const letGo = (beast: Beast, mind: Mind, dt: number) => {
    if (mind.letting <= 0) return;
    mind.letting -= dt;
    if (mind.letting > 0) relax(beast, Math.exp(-dt * 16));
    else compose(beast);
  };
  const offer = (mind: Mind, from: readonly Gesture[]): boolean => {
    const taken = new Set<unknown>();
    for (const { gesture } of minds.values()) if (gesture) taken.add(moveOf(gesture));
    const free = from.filter((one) => !taken.has(moveOf(one)));
    const chosen = pick(free.filter((one) => one !== mind.last)) ?? free[0];
    if (chosen) make(mind, chosen);
    return chosen !== undefined;
  };
  const show = (mind: Mind, from: readonly Gesture[]) => {
    if (!offer(mind, from)) mind.wait = TAKEN * (1 + Math.random());
  };

  const feel = (actor: Actor, feeling: Feeling, focus: number | null = null) => {
    const mind = mindOf(actor);
    mind.focus = focus;
    if (mind.feeling === feeling) return;
    mind.feeling = feeling;
    mind.wait = Math.min(mind.wait, 0.4 + Math.random() * 2);
  };

  const wants = (feeling: Feeling, { fright, style }: Beast["species"]) => {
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
    make(mind, nudge(sideOf(actor, friend)));
    make(mindOf(friend), glance(sideOf(friend, actor)), -0.7);
    return true;
  };

  const creep = ({ beast, ...post }: Actor, mind: Mind) => {
    if (beast.isWalking()) return;
    if (mind.creep === "out") {
      mind.creep = "held";
      mind.wait = 1.6 + Math.random() * 1.6;
      make(mind, CROSS[beast.species.style][0]);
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
      make(mindOf(actor), PRIDE[style]);
    }
  };

  const placeOf = ({ beast }: Actor) => beast.animal.group.position;
  const taunt = (side: Side | null) => {
    const turns = new Map<PieceKind, number>();
    for (const actor of troupe.actors()) {
      if ((side && actor.side !== side) || onStage(actor)) continue;
      const { kind, beast } = actor;
      const king = troupe.kingOf(actor.side);
      const turn = turns.get(kind) ?? 0;
      turns.set(kind, turn + 1);
      const mind = mindOf(actor);
      stop(mind);
      mind.taunt = tauntOf(beast.species.style, round + turn);
      mind.lag = king ? SPREAD * placeOf(king).distanceTo(placeOf(actor)) : 0;
    }
    if (turns.size === 0) return;
    round += 1;
    flinch = side && { side, wait: FLINCH };
  };
  const endTaunt = ({ beast }: Actor, mind: Mind) => {
    if (!mind.taunt) return;
    stop(mind);
    mind.taunt = null;
    mind.wait = firstWait();
    if (mind.dripping < Infinity) mind.dripping = 1 + Math.random() * DRIPPING;
    beast.quieten();
  };
  const hushTaunt = () => {
    flinch = null;
    for (const [actor, mind] of minds) endTaunt(actor, mind);
  };
  const recoil = (dt: number) => {
    if (!flinch || (flinch.wait -= dt) > 0) return;
    for (const actor of troupe.actors()) {
      if (actor.side === flinch.side || onStage(actor)) continue;
      const mind = mindOf(actor);
      mind.jolt = Math.max(mind.jolt, 0.35 + Math.random() * 0.35);
      actor.beast.perk();
    }
    flinch = null;
  };
  const isEchoed = (actor: Actor, move: Gesture) =>
    troupe.actors().some((other) => {
      const { gesture: busy } = mindOf(other);
      if (other === actor || !busy || moveOf(busy) !== moveOf(move)) return false;
      return placeOf(other).distanceTo(placeOf(actor)) < BESIDE;
    });
  const perform = (actor: Actor, mind: Mind, choices: Gesture[]) => {
    if (choices.length === 0) {
      endTaunt(actor, mind);
      return;
    }
    mind.lag = 0.1 + Math.random() * 0.3;
    const next = choices.find((move) => !isEchoed(actor, move));
    if (!next) return;
    mind.taunt = [];
    make(mind, next);
    if (next !== ROAR) return;
    mind.tempo = 1;
    actor.beast.roar();
  };

  const voice = (actor: Actor, { gesture: shown, feeling, taunt: taunting }: Mind) => {
    if (!shown?.call) return;
    if (taunting) {
      if (chorus > 0) return;
      chorus = CHORUS;
      actor.beast.say(shown.call, 0.8);
      return;
    }
    if (hush > 0) return;
    const idle = feeling === "calm";
    hush = (idle ? 4 : 2) + Math.random() * 5;
    actor.beast.say(shown.call, idle ? 0.3 : 0.6);
  };

  const begin = (actor: Actor, mind: Mind) => {
    const { feeling } = mind;
    const { style } = actor.beast.species;
    mind.wait = 7 + Math.random() * 16;
    if (feeling === "beaten") return;
    if (feeling === "proud") {
      if (Math.random() < 0.6) boast(actor, true);
      else show(mind, [PRIDE[style]]);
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
      show(mind, [style === "cat" || style === "dart" ? WRIGGLE : CROSS[style][0]]);
      return;
    }
    if (feeling === "calm") {
      if (Math.random() < SOCIAL && greet(actor, mind)) return;
      const cross = rivalNear(actor) && Math.random() < 0.6;
      show(mind, cross ? CROSS[style] : habitsOf(actor.kind, actor.side));
      return;
    }
    mind.wait = 2.5 + Math.random() * 4;
    show(mind, CROSS[style]);
  };

  const weather = (actors: readonly Actor[]) => {
    const { rain, thunder } = skies;
    const over = soaked && rain < DRIZZLE;
    soaked = rain > DOWNPOUR || (soaked && !over);
    for (const actor of actors) {
      const mind = mindOf(actor);
      if (over && Math.random() < WET) mind.dripping = 1 + Math.random() * DRIPPING;
      if (thunder === 0 || onStage(actor)) continue;
      mind.jolt = Math.max(mind.jolt, 0.4 * thunder * Math.random());
      actor.beast.perk();
    }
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
    taunt,
    isTaunting: () => [...minds.values()].some((mind) => mind.taunt !== null),
    hush: hushTaunt,
    focusOf: (actor) => {
      const focus = minds.get(actor)?.focus ?? null;
      const other = focus === null ? undefined : troupe.at(focus);
      return other === actor ? undefined : other;
    },
    feelingOf: (actor) => mindOf(actor).feeling,
    update: (dt) => {
      clock += dt;
      hush -= dt;
      chorus -= dt;
      recoil(dt);
      const actors = troupe.actors();
      weather(actors);
      for (const [actor, mind] of minds) {
        if (actors.includes(actor)) continue;
        for (const name of FEELINGS) actor.beast.mood[name] *= Math.exp(-dt * 6);
        stop(mind);
        endTaunt(actor, mind);
        letGo(actor.beast, mind, dt);
        if (!actor.beast.animal.group.parent) minds.delete(actor);
      }
      for (const actor of actors) {
        const { beast } = actor;
        const mind = mindOf(actor);
        const away = onStage(actor);
        const feeling = mind.taunt ? "proud" : mind.feeling;
        if (away) {
          stop(mind);
          endTaunt(actor, mind);
          mind.creep = null;
          mind.jolt = 0;
          for (const name of FEELINGS) wanted[name] = 0;
        } else {
          wants(feeling, beast.species);
          beast.stand(
            (feeling !== "calm" && feeling !== "proud") || mind.gesture?.upright === true,
          );
          mind.wait -= dt;
          mind.dripping -= dt;
          const idle = !beast.isWalking() && !mind.gesture;
          if (mind.creep) creep(actor, mind);
          else if (mind.taunt) {
            mind.lag -= dt;
            if (idle && mind.lag < 0 && !beast.isBusy()) perform(actor, mind, mind.taunt);
          } else if (idle && mind.dripping < 0) {
            const dried = offer(mind, DRYING[beast.species.style]);
            mind.dripping = dried ? Infinity : TAKEN * (1 + Math.random());
          } else if (idle && mind.wait < 0) begin(actor, mind);
        }
        for (const name of FEELINGS) extra[name] = 0;
        if (mind.gesture) {
          if (mind.past <= 0 && mind.past + dt > 0) voice(actor, mind);
          mind.past += dt * mind.tempo;
          const share = mind.past / mind.gesture.seconds;
          if (beast.isWalking()) stop(mind);
          else if (share < 1) mind.gesture.show(Math.max(0, share), extra, beast, mind.way);
          else {
            mind.gesture = null;
            compose(beast);
          }
        } else letGo(beast, mind, dt);
        mind.jolt = Math.max(0, mind.jolt - dt * 1.1);
        extra.low += 0.6 * ease(mind.jolt);
        extra.nod += 0.25 * ease(mind.jolt);
        if (!away && (feeling === "afraid" || feeling === "cornered"))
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
