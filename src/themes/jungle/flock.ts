import * as THREE from "three/webgpu";
import { between, clamp, lerp, turnBetween } from "../../animals/blend.ts";
import { type Course, type Route, routeThrough } from "./route.ts";
import { type Habit, type Pose, habitOf, rest } from "./perching.ts";

export interface Perch {
  at: THREE.Vector3;
  away: THREE.Vector3;
  level: boolean;
}

export interface Build {
  hip: number;
  sole: number;
  back: number;
}

export type BirdName = "parrot" | "turaco" | "hornbill";

interface Nature {
  cruise: number;
  beats: number;
  sweep: number;
  glides: readonly [flaps: number, glides: number];
  upright: number;
  neck: number;
  heights: readonly [low: number, high: number];
  stays: readonly [least: number, most: number];
}

export const NATURES: Record<BirdName, Nature> = {
  parrot: {
    cruise: 6.6,
    beats: 5.2,
    sweep: 0.62,
    glides: [2.6, 0.5],
    upright: 0.82,
    neck: 0.1,
    heights: [5.2, 10],
    stays: [14, 34],
  },
  turaco: {
    cruise: 5.2,
    beats: 3.5,
    sweep: 0.8,
    glides: [1.1, 1.3],
    upright: 0.42,
    neck: 0.72,
    heights: [4.6, 7.5],
    stays: [16, 40],
  },
  hornbill: {
    cruise: 5.6,
    beats: 2.3,
    sweep: 0.72,
    glides: [1.9, 2.1],
    upright: 0.62,
    neck: 0.42,
    heights: [6.5, 12],
    stays: [22, 50],
  },
};

export const ROOF = 4.2;
export const HOME = 48;
const RIM = { reach: 13, height: 3.1, near: 3.2 };
const BOARD = 9.2;
const TRIES = 24;
const LOWNESS = 10_000;
const TIGHTEST = 4.4;
const STRIDE = 1.5;
const CLIMB = 3;
const DESCENT = 4;
const WANDERS = 0.75;
const LEVEL_PITCH = 0.3;
const FLARED = 0.5;
const PULL = 4.2;
const SLOWEST = 0.75;
const SPRING = 1.7;
const POISED = 0.38;
const SWINGING = 0.14;
const SETTLING = 0.55;
const SCARED = { near: 1.7, reach: 2.4, least: 0.3 };
const RETURNS = [6, 30] as const;
const DREAD = [0.2, 4] as const;
const ABSENCE = [16, 48] as const;
const ONWARD = 0.55;
const PATIENT = 1;
const TOGETHER = { late: [0.35, 0.8], aside: 1.3 } as const;

interface Tour {
  via: Course | null;
  height: number;
}

export interface Flight {
  curve: THREE.CatmullRomCurve3;
  long: number;
  perch: Perch | null;
  left: Perch | null;
  tour: Tour;
}

interface Sketch {
  points: THREE.Vector3[];
  low: number;
  long: number;
  tour: Tour;
}

interface Start {
  at: THREE.Vector3;
  way: THREE.Vector3 | null;
  perch: Perch | null;
}

type State =
  | { kind: "away"; left: number }
  | {
      kind: "perched";
      perch: Perch;
      left: number;
      since: number;
      from: number;
      habit: Habit;
      goes: "home" | "perch" | null;
    }
  | {
      kind: "poised";
      perch: Perch;
      flight: Flight;
      past: number;
      from: number;
      pitch: number;
      open: [right: number, left: number];
    }
  | { kind: "flying"; flight: Flight; gone: number; speed: number; past: number };

export interface Bird extends Pose {
  name: BirdName;
  build: Build;
  nature: Nature;
  state: State;
  mate: Bird | null;
  leads: boolean;
  beat: number;
  effort: number;
  gliding: boolean;
  spell: number;
  bank: number;
  scared: boolean;
  dread: number | null;
}

export interface Flock {
  birds: readonly Bird[];
  startle: (x: number, z: number, weight: number) => void;
  update: (dt: number, stormy: boolean) => void;
}

const UP = new THREE.Vector3(0, 1, 0);
const euler = new THREE.Euler(0, 0, 0, "YXZ");
const tangent = new THREE.Vector3();

export const wayOf = (heading: number) =>
  new THREE.Vector3(-Math.sin(heading), 0, -Math.cos(heading));
const headingOf = (way: THREE.Vector3) => Math.atan2(-way.x, -way.z);

export function standOn(
  { hip, sole, back }: Build,
  perch: THREE.Vector3,
  heading: number,
  pitch: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  euler.set(pitch, heading, 0);
  out.set(0, hip, back).applyEuler(euler).negate();
  return out.add(perch).addScaledVector(UP, hip - sole);
}

const relax = (bird: Bird, dt: number) => {
  const left = Math.exp(-dt * 10);
  bird.nod *= left;
  bird.sway *= left;
  bird.bob *= left;
  bird.flick *= left;
  bird.reach[0] *= left;
  bird.reach[1] *= left;
};

const uprightOf = (bird: Bird, perch: Perch) =>
  perch.level ? Math.min(bird.nature.upright, LEVEL_PITCH) : bird.nature.upright;

const courseOf = ({ x, z }: THREE.Vector3, way: THREE.Vector3): Course => ({
  x,
  z,
  angle: Math.atan2(way.z, way.x),
});

function sinks(points: readonly THREE.Vector3[], ends: readonly THREE.Vector3[]): number {
  let low = 0;
  for (const { x, y, z } of points) {
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > RIM.reach) continue;
    const landing = ends.some((end) => Math.hypot(end.x - x, end.z - z) < RIM.near);
    low = Math.max(low, (edge < BOARD ? ROOF : landing ? 0 : RIM.height) - y);
  }
  return low;
}

function soar(route: Route, from: number, to: number, height: number): THREE.Vector3[] {
  const fits = (route.long + CLIMB * from + DESCENT * to) / (CLIMB + DESCENT);
  const top = Math.max(from, to, Math.min(height, fits));
  const count = Math.max(2, Math.round(route.long / STRIDE));
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= count; i++) {
    const gone = (route.long * i) / count;
    const { x, z } = route.at(gone);
    const rising = 1 - between(0, CLIMB * (top - from) + 1e-3, gone);
    const sinking = 1 - between(0, DESCENT * (top - to) + 1e-3, route.long - gone);
    points.push(new THREE.Vector3(x, top - (top - from) * rising - (top - to) * sinking, z));
  }
  return points;
}

export function createFlock(
  perches: readonly Perch[],
  builds: Record<BirdName, Build>,
  names: readonly BirdName[],
  random: () => number = Math.random,
): Flock {
  const range = ([least, most]: readonly [number, number]) => least + (most - least) * random();
  const birds: Bird[] = [];
  for (const name of names) {
    const mate = birds.find((other) => other.name === name && !other.mate) ?? null;
    const bird: Bird = {
      ...rest(),
      name,
      build: builds[name],
      nature: NATURES[name],
      state: { kind: "away", left: range([2, 14]) },
      mate,
      leads: !mate,
      beat: random() * 6,
      effort: 0,
      gliding: false,
      spell: 1,
      bank: 0,
      scared: false,
      dread: null,
    };
    if (mate) mate.mate = bird;
    birds.push(bird);
  }

  const flightOf = ({ state }: Bird) =>
    state.kind === "flying" || state.kind === "poised" ? state.flight : null;
  const perchOf = ({ state }: Bird): Perch | null =>
    state.kind === "perched" || state.kind === "poised"
      ? state.kind === "poised"
        ? state.flight.perch
        : state.perch
      : state.kind === "flying"
        ? state.flight.perch
        : null;
  const free = () => {
    const taken = birds.flatMap((bird) => {
      const { state } = bird;
      const held = perchOf(bird);
      return [...(held ? [held] : []), ...(state.kind === "poised" ? [state.perch] : [])];
    });
    return perches.filter((perch) => !taken.includes(perch));
  };
  const choosePerch = (bird: Bird, from: THREE.Vector3): Perch | null => {
    const open = free().filter(({ at }) => Math.hypot(at.x - from.x, at.z - from.z) > 5);
    const beside = bird.mate && !bird.leads ? perchOf(bird.mate) : null;
    if (beside)
      return (
        open.sort((a, b) => a.at.distanceTo(beside.at) - b.at.distanceTo(beside.at))[0] ?? null
      );
    const high = open.filter(({ level }) => !level);
    const pool = high.length > 0 && random() < 0.4 ? high : open;
    return pool[Math.floor(random() * pool.length)] ?? null;
  };

  const plot = (bird: Bird, from: Start, perch: Perch | null): Flight => {
    const led = bird.mate && !bird.leads ? flightOf(bird.mate) : null;
    const roams = random() < WANDERS;
    let best: Sketch | null = null;
    let least = Infinity;
    for (let i = 0; i < TRIES; i++) {
      const next = sketch(bird, from, perch, led?.tour ?? null, roams);
      const cost = LOWNESS * next.low + next.long * range([0.4, 1.6]);
      if (cost >= least) continue;
      best = next;
      least = cost;
    }
    const { points, tour } = best!;
    const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
    curve.arcLengthDivisions = 8 * points.length;
    return { curve, long: curve.getLength(), perch, left: from.perch, tour };
  };

  const wander = ({ nature }: Bird, led: Tour | null, roams: boolean): Tour => {
    const aside = TOGETHER.aside;
    if (led)
      return {
        via: led.via && { ...led.via, x: led.via.x + aside, z: led.via.z + aside },
        height: led.height + range([0.2, 0.9]),
      };
    const [angle, far] = [range([0, 2 * Math.PI]), range([2, 9])];
    const via = {
      x: Math.cos(angle) * far,
      z: Math.sin(angle) * far,
      angle: range([0, 2 * Math.PI]),
    };
    return { via: roams ? via : null, height: range(nature.heights) };
  };

  const sketch = (
    bird: Bird,
    from: Start,
    perch: Perch | null,
    led: Tour | null,
    roams: boolean,
  ): Sketch => {
    const tour = from.way
      ? { via: null, height: range(bird.nature.heights) }
      : wander(bird, led, roams);
    const lead: THREE.Vector3[] = [];
    const tail: THREE.Vector3[] = [];
    const ends: THREE.Vector3[] = [];
    let begin: { at: THREE.Vector3; way: THREE.Vector3 };
    let finish: { at: THREE.Vector3; way: THREE.Vector3 };
    if (from.perch) {
      const way = wayOf(headingOf(from.perch.away) + range([-1.5, 1.5]));
      const off = (far: number, up: number) =>
        from.at.clone().addScaledVector(way, far).addScaledVector(UP, up);
      lead.push(from.at.clone(), off(1.1, 0.55));
      ends.push(from.at);
      begin = { at: off(3.4, 2.1), way };
    } else {
      const way = from.way ?? from.at.clone().setY(0).negate();
      begin = { at: from.at.clone(), way };
    }
    if (perch) {
      const coming = wayOf(headingOf(perch.away) + range([1.2, 2 * Math.PI - 1.2]));
      const pitch = uprightOf(bird, perch) + FLARED;
      const end = standOn(bird.build, perch.at, headingOf(coming), pitch, new THREE.Vector3());
      const off = (far: number, up: number) =>
        end.clone().addScaledVector(coming, -far).addScaledVector(UP, up);
      tail.push(off(2, 0.14), off(0.5, -0.04), end);
      ends.push(perch.at);
      finish = { at: off(5.2, 1.7), way: coming };
    } else {
      const ahead = from.way
        ? Math.atan2(from.way.z, from.way.x)
        : Math.atan2(from.at.z, from.at.x);
      const angle = ahead + range(from.way ? [-0.7, 0.7] : [-2.2, 2.2]);
      const way = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      finish = {
        at: way
          .clone()
          .multiplyScalar(HOME)
          .setY(tour.height + 2),
        way,
      };
    }
    const stops = [
      courseOf(begin.at, begin.way),
      ...(tour.via ? [tour.via] : []),
      courseOf(finish.at, finish.way),
    ];
    const route = routeThrough(stops, TIGHTEST);
    const points = [...lead, ...soar(route, begin.at.y, finish.at.y, tour.height), ...tail];
    return { points, low: sinks(points, ends), long: route.long, tour };
  };

  const home = () => {
    const angle = random() * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * HOME, range([7, 12]), Math.sin(angle) * HOME);
  };

  const fly = (bird: Bird, flight: Flight, speed: number) => {
    bird.state = { kind: "flying", flight, gone: 0, speed, past: 0 };
    bird.visible = true;
  };
  const arrive = (bird: Bird) => {
    const at = bird.mate && !bird.leads ? besideMate(bird.mate) : home();
    const perch = choosePerch(bird, at);
    const flight = plot(bird, { at, way: null, perch: null }, perch);
    bird.at.copy(at);
    bird.heading = headingOf(flight.curve.getTangentAt(0.001, tangent));
    fly(bird, flight, bird.nature.cruise);
  };
  const besideMate = (mate: Bird) =>
    mate.state.kind === "flying" && !mate.state.flight.left
      ? mate.state.flight.curve
          .getPoint(0)
          .add(new THREE.Vector3(TOGETHER.aside, 0.6, TOGETHER.aside))
      : home();
  const depart = (bird: Bird, toHome: boolean) => {
    if (bird.state.kind !== "perched") return;
    const { perch } = bird.state;
    const goal = toHome ? null : choosePerch(bird, perch.at);
    const at = standOn(
      bird.build,
      perch.at,
      bird.heading,
      uprightOf(bird, perch),
      new THREE.Vector3(),
    );
    const flight = plot(bird, { at, way: null, perch }, goal);
    bird.state = {
      kind: "poised",
      perch,
      flight,
      past: 0,
      from: bird.heading,
      pitch: bird.pitch,
      open: [...bird.open],
    };
  };
  const follow = (bird: Bird, goes: "home" | "perch") => {
    const { mate } = bird;
    if (!bird.leads || !mate) return;
    const { state } = mate;
    if (state.kind !== "perched" && state.kind !== "away") return;
    state.left = Math.min(state.left, range(TOGETHER.late));
    if (state.kind === "perched") state.goes = goes;
  };

  const perched = (bird: Bird, state: State & { kind: "perched" }, dt: number, stormy: boolean) => {
    state.since += dt;
    state.left -= dt;
    const { perch } = state;
    const upright = uprightOf(bird, perch);
    state.habit.update(bird, dt, state.since > SETTLING);
    const settled = between(0, SETTLING, state.since);
    const pitch = lerp(state.from, upright + bird.nod, settled);
    bird.pitch = pitch;
    bird.roll = bird.sway;
    bird.neck = lerp(0, bird.nature.neck, settled);
    bird.legs = 0;
    bird.grip = 1;
    bird.foothold.copy(perch.at);
    bird.cock = perch.level ? clamp(pitch - 0.02, 0, 0.6) * 0.9 : 0.1;
    bird.fan = Math.max(bird.fan * Math.exp(-dt * 5), bird.flick);
    bird.lift = 0;
    bird.bend = 0;
    bird.twist = 0;
    const shut = Math.max(0, 1 - state.since / 0.32);
    bird.open[0] = Math.max(shut, bird.reach[0]);
    bird.open[1] = Math.max(shut, bird.reach[1]);
    if (shut > 0) bird.lift = 0.5 * shut;
    standOn(bird.build, perch.at, bird.heading, pitch, bird.at);
    bird.at.y += bird.bob;
    if (stormy) {
      bird.dread ??= range(DREAD);
      bird.dread -= dt;
      state.left = Math.min(state.left, bird.dread);
    }
    if (state.left > 0 || state.since < SETTLING) return;
    const waits = !bird.leads && bird.mate?.state.kind === "perched" && !state.goes;
    if (waits && !bird.scared && !stormy) {
      state.left = PATIENT;
      return;
    }
    const goes = stormy ? "home" : (state.goes ?? (random() < ONWARD ? "perch" : "home"));
    depart(bird, goes === "home");
    follow(bird, goes);
  };

  const poised = (bird: Bird, state: State & { kind: "poised" }, dt: number) => {
    state.past += dt;
    state.flight.curve.getTangentAt(0.001, tangent);
    const goal = headingOf(tangent);
    const swing = Math.abs(turnBetween(state.from, goal));
    const share = clamp(state.past / (POISED + SWINGING * swing));
    const turned = between(0, 0.55, share);
    bird.heading = state.from + turnBetween(state.from, goal) * turned;
    const crouch = Math.sin(Math.PI * between(0.35, 1, share));
    const upright = uprightOf(bird, state.perch);
    bird.pitch = lerp(state.pitch, upright, between(0, 0.6, share)) - 0.18 * crouch;
    standOn(bird.build, state.perch.at, bird.heading, bird.pitch, bird.at);
    relax(bird, dt);
    bird.at.y += bird.bob + 0.05 * Math.sin(Math.PI * turned) - 0.045 * crouch;
    bird.yaw *= Math.exp(-dt * 12);
    bird.dip *= Math.exp(-dt * 12);
    bird.tilt *= Math.exp(-dt * 12);
    bird.roll *= Math.exp(-dt * 12);
    bird.fluff *= Math.exp(-dt * 9);
    bird.gape *= Math.exp(-dt * 12);
    const ready = between(0.6, 1, share);
    const folding = 1 - between(0, 0.6, share);
    bird.open[0] = lerp(state.open[0] * folding, 0.8, ready);
    bird.open[1] = lerp(state.open[1] * folding, 0.8, ready);
    bird.lift = ready * 0.9;
    if (share < 1) return;
    state.flight.curve.points[0]!.copy(bird.at);
    state.flight.curve.updateArcLengths();
    bird.beat = 0;
    bird.gliding = false;
    bird.spell = 1.6;
    fly(bird, state.flight, SPRING);
  };

  const flying = (bird: Bird, state: State & { kind: "flying" }, dt: number, stormy: boolean) => {
    const { nature, build } = bird;
    let { flight } = state;
    if (stormy && flight.perch && flight.long - state.gone > 4) {
      flight.curve.getTangentAt(clamp(state.gone / flight.long), tangent);
      flight = plot(bird, { at: bird.at.clone(), way: tangent.clone(), perch: null }, null);
      state.flight = flight;
      state.gone = 0;
      state.past = Math.max(state.past, 2);
    }
    state.past += dt;
    const left = flight.long - state.gone;
    const { perch } = flight;
    const braked = perch ? Math.sqrt(SLOWEST ** 2 + 2 * PULL * Math.max(0, left)) : Infinity;
    const wanted = Math.min(nature.cruise, braked);
    state.speed = Math.min(
      braked,
      state.speed + (wanted - state.speed) * (1 - Math.exp(-dt * 1.5)),
    );
    state.gone = Math.min(flight.long, state.gone + state.speed * dt);
    const share = state.gone / flight.long;
    flight.curve.getPointAt(share, bird.at);
    flight.curve.getTangentAt(Math.min(share, 0.9995), tangent);
    const flat = Math.hypot(tangent.x, tangent.z);
    const before = bird.heading;
    const flare = perch ? between(2.6, 0.25, left) : 0;
    const steer = perch && left < 0.4 ? bird.heading : headingOf(tangent);
    if (flat > 0.05) bird.heading += turnBetween(bird.heading, steer) * (1 - Math.exp(-dt * 14));
    const turning = turnBetween(before, bird.heading) / Math.max(dt, 1e-3);
    const lean = clamp(Math.atan((turning * state.speed) / 8.5), -0.95, 0.95) * (1 - flare);
    bird.bank += (lean - bird.bank) * (1 - Math.exp(-dt * 5));
    const climb = Math.atan2(tangent.y, flat);
    const launch = flight.left ? 1 - between(0.1, 1.3, state.past) : 0;
    const wants = clamp(0.34 + climb * 1.3 + launch + flare * 0.7, 0, 1.25);
    bird.effort += (wants - bird.effort) * (1 - Math.exp(-dt * 6));

    bird.spell -= dt;
    if (bird.spell <= 0) {
      const [flaps, glides] = nature.glides;
      bird.gliding = !bird.gliding;
      bird.spell = (bird.gliding ? glides : flaps) * range([0.6, 1.4]);
    }
    const coasting = bird.gliding && bird.effort < 0.62 && launch < 0.05 && flare < 0.05;
    bird.beat += dt * Math.PI * 2 * nature.beats * (0.82 + 0.3 * bird.effort);
    const vigour = bird.vigour + ((coasting ? 0 : 1) - bird.vigour) * (1 - Math.exp(-dt * 7));
    bird.vigour = vigour;
    const down = Math.sin(bird.beat);
    const sweep = nature.sweep * (0.72 + 0.5 * bird.effort) * vigour;
    const rising = Math.max(0, -down) * vigour;
    bird.lift = 0.1 + sweep * Math.cos(bird.beat) + 0.16 * (1 - vigour) + 0.2 * flare;
    bird.bend = down * sweep * (down > 0 ? 0.32 : 0.72);
    bird.twist = -0.3 * down * vigour + 0.45 * flare;
    const spring = flight.left ? between(0, 0.12, state.past) : 1;
    bird.open[0] = bird.open[1] = lerp(0.8, 1, spring) * (1 - 0.34 * rising * (1 - 0.6 * flare));

    const cruising = climb * 0.6 + 0.06 * vigour;
    const poise = perch ? uprightOf(bird, perch) + FLARED : 0;
    const stood = flight.left ? uprightOf(bird, flight.left) : 0;
    const began = flight.left ? between(0, 0.5, state.past) : 1;
    bird.neck = nature.neck * (1 - began);
    bird.pitch = lerp(lerp(stood, cruising + launch * 0.45, began), poise, flare);
    bird.roll = bird.bank;
    bird.at.y -= Math.cos(bird.beat + 0.5) * sweep * 0.028 * (1 - flare) * began;
    bird.fan = 0.12 + 0.88 * Math.max(flare, launch * 0.6) + 0.3 * Math.abs(bird.bank);
    bird.cock = -0.1 * vigour - 0.45 * flare;
    bird.yaw = clamp(turning * 0.25, -0.5, 0.5);
    bird.dip = lerp(climb * 0.4, -0.12, flare);
    bird.tilt = bird.bank * 0.25;
    bird.legs = perch ? Math.max(1 - between(2.6, 0.7, left), 0) : 1;
    if (flight.left) bird.legs *= between(0.05, 0.7, state.past);
    relax(bird, dt);
    bird.fluff *= Math.exp(-dt * 8);
    bird.gape *= Math.exp(-dt * 8);
    bird.crest += (0 - bird.crest) * (1 - Math.exp(-dt * 6));
    bird.grip = perch ? between(0.5, 0.05, left) : 0;
    if (perch) bird.foothold.copy(perch.at);
    if (state.gone < flight.long) return;
    if (!perch) {
      bird.visible = false;
      bird.state = { kind: "away", left: range(stormy ? RETURNS : ABSENCE) };
      return;
    }
    standOn(build, perch.at, bird.heading, bird.pitch, bird.at);
    bird.scared = false;
    bird.state = {
      kind: "perched",
      perch,
      left: range(nature.stays),
      since: 0,
      from: bird.pitch,
      habit: habitOf(bird.name, random),
      goes: null,
    };
  };

  const settle = (bird: Bird) => {
    const perch = choosePerch(bird, new THREE.Vector3(0, 0, 0));
    if (!perch) return;
    bird.heading = headingOf(perch.away.clone().applyAxisAngle(UP, range([1.2, 5])));
    bird.visible = true;
    bird.state = {
      kind: "perched",
      perch,
      left: range(bird.nature.stays),
      since: 9,
      from: uprightOf(bird, perch),
      habit: habitOf(bird.name, random),
      goes: null,
    };
  };
  for (const name of new Set(names))
    if (random() < 0.7) for (const bird of birds.filter((each) => each.name === name)) settle(bird);

  return {
    birds,
    startle: (x, z, weight) => {
      if (weight < SCARED.least) return;
      const near = SCARED.near + SCARED.reach * Math.min(1, weight);
      for (const bird of birds) {
        const { state } = bird;
        if (state.kind === "perched" && state.since > 1)
          if (Math.hypot(state.perch.at.x - x, state.perch.at.z - z) < near) {
            state.left = Math.min(state.left, range([0.02, 0.35]));
            bird.scared = true;
          }
      }
    },
    update: (dt, stormy) => {
      for (const bird of birds) {
        const { state } = bird;
        if (!stormy) bird.dread = null;
        if (state.kind === "perched") perched(bird, state, dt, stormy);
        else if (state.kind === "poised") poised(bird, state, dt);
        else if (state.kind === "flying") flying(bird, state, dt, stormy);
        else if (stormy) state.left = Math.max(state.left, RETURNS[0]);
        else {
          state.left -= dt;
          if (state.left > 0) continue;
          arrive(bird);
          follow(bird, "perch");
        }
      }
    },
  };
}
