import * as THREE from "three/webgpu";
import type { Mood } from "../animals/act.ts";
import type { Beast } from "../animals/beast.ts";
import { between, clamp, ease, lerp } from "../animals/blend.ts";
import type { Style } from "../animals/species.ts";
import type { PieceKind, Side } from "../chess/rules.ts";
import type { Call } from "../sound/noises.ts";

export type Way = 1 | -1;

export interface Gesture {
  seconds: number;
  call?: Call;
  upright?: boolean;
  kin?: string;
  show: (share: number, into: Mood, beast: Beast, way: Way) => void;
}

interface Extras {
  call?: Call;
  upright?: boolean;
  kin?: string;
}

const wave = (share: number) => Math.sin(Math.PI * share);
const held = (share: number, rise = 0.25) =>
  between(0, rise, share) * (1 - between(1 - rise, 1, share));
const gesture = (seconds: number, show: Gesture["show"], extras: Extras = {}): Gesture => ({
  seconds,
  show,
  ...extras,
});

export const moveOf = (shown: Gesture) => shown.kin ?? shown;

const LOOSE = 0.97;
const spot = new THREE.Vector3();
const touch = { at: new THREE.Vector3(), normal: new THREE.Vector3() };
const foreOf = (way: Way) => (way > 0 ? "foreR" : "foreL");
const shoulderOf = (way: Way) => (way > 0 ? "humerus_R" : "humerus_L");

const raise = (beast: Beast, way: Way, at: THREE.Vector3, weight: number, curl: number) => {
  const paw = beast.act.paws[foreOf(way)];
  paw.at.copy(at);
  paw.weight = weight * LOOSE;
  paw.curl = curl;
};
const reach = (beast: Beast, at: THREE.Vector3, share: number, dive = 0) => {
  beast.act.aim.copy(at);
  beast.act.reach = share;
  beast.act.dive = dive;
};
const inFront = (beast: Beast, x: number, y: number, z: number) => {
  const { size } = beast.species;
  return beast.toWorld(x * size, y * size, z * size, spot);
};
const fromFoot = (beast: Beast, way: Way, x: number, y: number) => {
  const { size, scale } = beast.species;
  const { rotation } = beast.animal.group;
  const { at } = beast.feet[way > 0 ? 3 : 1]!;
  const far = x * size * scale;
  spot.set(Math.cos(rotation.y) * far, y * size * scale, -Math.sin(rotation.y) * far);
  return spot.add(at);
};
const byShoulder = (beast: Beast, way: Way, x: number, y: number, z: number) => {
  const { size, scale } = beast.species;
  const from = beast.animal.restOf(shoulderOf(way));
  const high = beast.at(shoulderOf(way), spot).y;
  const at = beast.toWorld(from.x + x * size, 0, from.z + z * way * size, spot);
  at.y = high + y * size * scale;
  return at;
};

const yawn = (deep: number, seconds: number) =>
  gesture(
    seconds,
    (t, into, _, way) => {
      const open = between(0.12, 0.42, t) * (1 - between(0.6, 0.82, t));
      into.gape += deep * open;
      into.nod += 0.32 * deep * wave(t);
      into.turn += 0.12 * way * open;
      into.snarl += 0.5 * open;
    },
    { kin: "yawn" },
  );

const survey = (wide: number, seconds: number) =>
  gesture(
    seconds,
    (t, into, _, way) => {
      const swing = Math.sin(t * Math.PI * 2) * held(t, 0.12);
      into.turn += wide * way * swing;
      into.nod += 0.1 * held(t);
      into.ears += 0.5 * swing;
    },
    { kin: "survey" },
  );

const GROOM = gesture(6.5, (t, into, beast, way) => {
  const up = held(t, 0.16);
  const lick = Math.sin(t * 6.5 * Math.PI * 2 * 0.95);
  raise(beast, way, byShoulder(beast, way, 0.36, -0.2 + 0.025 * lick * up, -0.09), up, 0.95);
  spot.y += 0.075 * beast.species.scale;
  reach(beast, spot, 0.78 * between(0.08, 0.24, t) * (1 - between(0.8, 0.96, t)), -0.5);
  into.gape += (0.16 + 0.1 * lick) * up;
  into.ears += 0.25 * up;
});

const LICK_LIPS = gesture(2.2, (t, into) => {
  into.gape += 0.22 * Math.sin(t * Math.PI * 3) ** 2 * wave(t);
  into.nod += 0.1 * wave(t);
});

const STRETCH = gesture(
  6.2,
  (t, into, beast) => {
    const bow = between(0.28, 0.45, t) * (1 - between(0.68, 0.84, t));
    into.pitch -= 0.3 * bow;
    into.low += 0.15 * bow;
    into.tail += 0.7 * bow;
    into.nod += 0.45 * bow;
    into.gape += 0.75 * between(0.42, 0.52, t) * (1 - between(0.6, 0.7, t));
    for (const way of [-1, 1] as const)
      raise(beast, way, inFront(beast, 0.86, 0, 0.13 * way), bow > 0.01 ? ease(bow) : 0, 0);
  },
  { upright: true },
);

const smell = (ahead: number, seconds: number, bend: number) =>
  gesture(
    seconds,
    (t, into, beast, way) => {
      const down = held(t, 0.2);
      const drift = Math.sin(t * seconds * 1.3) * 0.16 * way;
      const sniff = Math.abs(Math.sin(t * seconds * 7)) * 0.02;
      reach(beast, inFront(beast, ahead, 0.05 + sniff, drift), 0.9 * down, -0.75);
      into.pitch -= bend * down;
      into.low += bend * 1.8 * down;
      into.ears += 0.3 * Math.sin(t * 9) * down;
    },
    { upright: true, call: "mutter", kin: "smell" },
  );

const GRAZE = gesture(
  8.5,
  (t, into, beast, way) => {
    const down = held(t, 0.17);
    const pull = Math.sin(t * 8.5 * 4.2);
    reach(
      beast,
      inFront(beast, 0.98, 0.06 + 0.03 * Math.max(0, pull), 0.18 * way),
      0.94 * down,
      -1.05,
    );
    into.pitch -= 0.13 * down;
    into.low += 0.22 * down;
    into.gape += 0.2 * Math.max(0, pull) * down;
    into.ears += 0.7 * Math.sin(t * 11) * down;
    into.tail += 0.5 * Math.max(0, Math.sin(t * 21)) * down;
  },
  { call: "mutter" },
);

const FLANK_NIBBLE = gesture(4, (t, into, _, way) => {
  into.turn += 1.25 * way * held(t);
  into.nod -= (0.35 + 0.06 * Math.sin(t * 40)) * held(t);
  into.gape += 0.12 * Math.sin(t * 40) ** 2 * held(t);
});

const EARS = gesture(3.2, (t, into, _, way) => {
  into.ears += way * Math.sin(t * Math.PI * 3) * held(t, 0.15);
  into.turn += 0.22 * way * held(t);
});

const STAMP = gesture(1.5, (t, into, beast, way) => {
  const up = between(0.1, 0.4, t) * (1 - between(0.52, 0.62, t));
  const weight = between(0, 0.12, t) * (1 - between(0.64, 0.74, t));
  raise(beast, way, fromFoot(beast, way, 0.06 * up, 0.17 * up), weight, 0.8 * up);
  into.nod += 0.16 * up;
  into.tail += 0.5 * wave(t);
});

const TOSS = gesture(
  1.6,
  (t, into) => {
    into.nod += 0.42 * Math.sin(t * Math.PI * 3) * wave(t);
    into.gape += 0.2 * wave(t);
    into.tail += 0.5 * wave(t);
  },
  { call: "alarm" },
);

const TRUNK_SEARCH = gesture(
  5.5,
  (t, into, _, way) => {
    into.trunk -= (0.16 + 0.12 * Math.sin(t * 13)) * held(t);
    into.nod -= 0.24 * held(t);
    into.turn += 0.34 * way * Math.sin(t * Math.PI * 3) * held(t);
    into.snarl += 0.18 * Math.sin(t * 8) ** 2 * held(t);
  },
  { call: "mutter" },
);

const TRUNK_FEED = gesture(6, (t, into, _, way) => {
  const pick = between(0, 0.14, t) * (1 - between(0.22, 0.36, t));
  const bring = between(0.24, 0.42, t) * (1 - between(0.62, 0.8, t));
  into.trunk -= 0.12 * pick + bring;
  into.nod += -0.26 * pick + 0.12 * bring;
  into.turn += 0.16 * way * pick;
  into.gape += 0.5 * between(0.34, 0.44, t) * (1 - between(0.52, 0.6, t));
  into.gape += 0.12 * Math.sin(t * 34) ** 2 * between(0.62, 0.7, t) * (1 - between(0.94, 1, t));
});

const ROCK = gesture(7.5, (t, into, _, way) => {
  const slow = Math.sin(t * Math.PI * 5);
  into.lean += 0.055 * way * slow * held(t, 0.15);
  into.turn += 0.1 * way * Math.sin(t * Math.PI * 5 - 0.7) * held(t, 0.15);
  into.snarl += 0.35 * Math.max(0, Math.sin(t * Math.PI * 7)) * held(t, 0.15);
});

const FOOT_SWING = gesture(4.6, (t, into, beast, way) => {
  const up = held(t, 0.2);
  const swing = Math.sin(t * 4.6 * 3.1) * 0.09;
  raise(beast, way, fromFoot(beast, way, swing * up, 0.055 * up), up, 0.35 * up);
  into.lean -= 0.03 * way * up;
});

const FLAP = gesture(2.4, (t, into) => {
  into.snarl += Math.sin(t * Math.PI * 3) ** 2 * 0.8;
});

const BURSTS = [
  { from: 0.14, to: 0.36, high: 1.36, round: 0.3 },
  { from: 0.42, to: 0.6, high: 1.24, round: 0.05 },
  { from: 0.65, to: 0.86, high: 1.12, round: 0.4 },
] as const;
const RAKES = 4.4;
const SCRATCH = gesture(5.6, (t, into, beast, way) => {
  const up = held(t, 0.13);
  let [high, round, busy]: number[] = [BURSTS[0].high, BURSTS[0].round, 0];
  for (const burst of BURSTS) {
    const there = between(burst.from - 0.07, burst.from, t);
    high = lerp(high!, burst.high, there);
    round = lerp(round!, burst.round, there);
    busy = Math.max(busy!, there * (1 - between(burst.to - 0.03, burst.to + 0.02, t)));
  }
  const beat = (t * 5.6 * RAKES) % 1;
  const pull = beat < 0.6 ? ease(beat / 0.6) : 1 - ease((beat - 0.6) / 0.4);
  const off = beat < 0.6 ? 0 : wave((beat - 0.6) / 0.4);
  beast.touch("trunk", high! + (0.07 - 0.15 * pull) * busy!, way * (Math.PI + round!), touch);
  const { size, scale } = beast.species;
  touch.at.addScaledVector(touch.normal, (0.028 * off * busy! - 0.05) * size * scale);
  raise(beast, way, touch.at, up, 0.45 + 0.45 * pull * busy!);
  const paw = beast.act.paws[foreOf(way)];
  paw.lined = paw.across = 1;
  paw.normal.set(0, 1, 0).lerp(touch.normal, up).normalize();
  into.lean += (0.05 + 0.012 * (pull - 0.5) * busy!) * way * up;
  into.turn -= 0.3 * way * up;
  into.nod -= (0.42 + 0.03 * pull * busy!) * up;
  into.ears += 0.2 * up;
  into.snarl += 0.22 * busy!;
});

const PICK_AND_EAT = gesture(5.4, (t, into, beast, way) => {
  const low = between(0, 0.16, t) * (1 - between(0.26, 0.44, t));
  const high = between(0.24, 0.44, t) * (1 - between(0.62, 0.76, t));
  const ground = inFront(beast, 0.62, 0.01, 0.16 * way).clone();
  beast.mouth(touch.at);
  touch.at.lerp(ground, 1 - ease(clamp((t - 0.24) / 0.2)));
  raise(beast, way, touch.at, Math.max(low, high), 0.35 * high);
  const { y } = beast.animal.group.rotation;
  touch.normal.set(0.62 * Math.cos(y), -0.78, -0.62 * Math.sin(y));
  beast.act.paws[foreOf(way)].normal.set(0, 1, 0).lerp(touch.normal, high).normalize();
  into.nod -= 0.4 * low - 0.05 * high;
  into.pitch -= 0.06 * low;
  into.turn += 0.18 * way * low;
  into.gape += 0.35 * between(0.36, 0.46, t) * (1 - between(0.5, 0.58, t));
  into.gape += 0.16 * Math.sin(t * 38) ** 2 * between(0.56, 0.64, t) * (1 - between(0.95, 1, t));
});

const SCANS = [
  [0, 0.9, 0.9, -0.4, -1, -1, 0.3, 0],
  [0, -0.7, 0.5, 0.5, 1, 0.1, -0.6, 0],
  [0, 0.35, 1, 0.6, 0.6, -0.8, -0.8, 0],
];
const scan = (index: number, seconds: number) =>
  gesture(seconds, (t, into, _, way) => {
    const looks = SCANS[index] ?? [];
    const at = clamp(t, 0, 0.999) * looks.length;
    const [from, to] = [looks[Math.max(0, Math.floor(at) - 1)] ?? 0, looks[Math.floor(at)] ?? 0];
    into.turn += 0.9 * way * lerp(from, to, ease((at % 1) * 5));
    into.nod += 0.14 * Math.abs(to) * held(t, 0.1);
  });

const SKY = gesture(2.6, (t, into, _, way) => {
  into.nod += 0.62 * held(t, 0.12);
  into.turn += 0.3 * way * Math.sin(t * 6) * held(t, 0.12);
});

const DIG = gesture(
  4.2,
  (t, into, beast) => {
    const down = between(0.12, 0.24, t) * (1 - between(0.82, 0.92, t));
    for (const way of [-1, 1] as const) {
      const beat = Math.sin(t * 4.2 * Math.PI * 2 * 4.5 + (way > 0 ? Math.PI : 0));
      inFront(beast, 0.72 + 0.1 * beat, 0.04 + 0.05 * Math.max(0, Math.cos(beat)), 0.11 * way);
      raise(beast, way, spot, down, 0.6 * Math.max(0, -beat));
    }
    into.nod -= 0.7 * down;
    into.low += 0.45 * down;
    into.wiggle += 0.35 * down;
    into.tail += 0.6 * down;
  },
  { upright: true, call: "mutter" },
);

export const glance = (way: number) =>
  gesture(2.6, (t, into) => {
    into.turn += 0.75 * way * held(t);
    into.nod += 0.12 * held(t);
  });

export const nudge = (way: number) =>
  gesture(
    2.2,
    (t, into) => {
      into.turn += 1.05 * way * held(t);
      into.nod -= 0.12 * held(t);
      into.lean -= (0.05 + 0.03 * Math.sin(t * 16)) * way * held(t);
    },
    { call: "mutter" },
  );

const GROWL = gesture(
  2,
  (t, into) => {
    into.snarl += held(t);
    into.gape += (0.42 + 0.04 * Math.sin(t * 60)) * held(t);
    into.nod -= 0.18 * held(t);
    into.low += 0.2 * held(t);
  },
  { call: "mutter" },
);
const HISS = gesture(
  1.4,
  (t, into) => {
    into.snarl += held(t);
    into.gape += 0.85 * held(t);
    into.arch += 0.35 * wave(t);
    into.tail += 0.6 * wave(t);
  },
  { call: "threat" },
);
const TRUMPET = gesture(
  2.4,
  (t, into) => {
    into.trunk += held(t);
    into.snarl += held(t);
    into.gape += 0.7 * held(t);
    into.nod += 0.35 * held(t);
    into.pitch += 0.05 * held(t);
  },
  { call: "boast" },
);
const BOB = gesture(
  1.6,
  (t, into) => {
    into.nod += 0.32 * Math.sin(t * Math.PI * 5) * wave(t);
    into.gape += 0.6 * held(t);
    into.snarl += held(t);
  },
  { call: "threat" },
);
export const WRIGGLE = gesture(
  0.9,
  (t, into) => {
    into.wiggle += wave(t);
    into.low += 0.25 * wave(t);
  },
  { call: "mutter" },
);

const PAWN_LOOKS = [scan(0, 3.4), scan(1, 2.6), scan(2, 4.1), SKY] as const;
const HABITS: Record<PieceKind, readonly Gesture[]> = {
  king: [yawn(1, 3.6), GROOM, survey(0.8, 6), LICK_LIPS],
  queen: [GROOM, STRETCH, survey(0.95, 4.2), smell(0.92, 5, 0.1), yawn(0.8, 2.6)],
  rook: [TRUNK_SEARCH, TRUNK_FEED, ROCK, FOOT_SWING, FLAP],
  bishop: [SCRATCH, PICK_AND_EAT, yawn(1.05, 3.1), survey(0.7, 3.6)],
  knight: [GRAZE, FLANK_NIBBLE, EARS, STAMP, survey(0.7, 5)],
  pawn: [...PAWN_LOOKS, DIG],
};
const PROWL: readonly Gesture[] = [...PAWN_LOOKS.slice(0, 3), DIG, smell(0.78, 4, 0.05)];

export const habitsOf = (kind: PieceKind, side: Side): readonly Gesture[] =>
  kind === "pawn" && side === "black" ? PROWL : HABITS[kind];

export const CROSS: Record<Style, readonly [Gesture, ...Gesture[]]> = {
  cat: [GROWL, HISS],
  ape: [BOB, yawn(1.05, 2.8)],
  tusker: [TRUMPET, FLAP],
  hoof: [TOSS, STAMP],
  dart: [HISS],
};

const LORDLY = gesture(
  3.6,
  (t, into, _, way) => {
    into.nod += 0.34 * held(t, 0.2);
    into.turn += 0.42 * way * Math.sin(t * Math.PI * 2) * held(t, 0.15);
    into.tail += 0.8 * held(t);
    into.gape += 0.3 * between(0.3, 0.4, t) * (1 - between(0.55, 0.7, t));
    into.snarl += 0.4 * held(t);
  },
  { call: "mutter", upright: true },
);
const REAR_UP = gesture(
  2.8,
  (t, into, beast) => {
    const up = between(0.06, 0.24, t) * (1 - between(0.72, 0.92, t));
    const beat = Math.sin(t * 2.8 * Math.PI * 4);
    into.pitch += 0.5 * up;
    into.nod += 0.22 * up;
    into.gape += (0.75 + 0.2 * beat) * up;
    into.snarl += up;
    for (const way of [-1, 1] as const) {
      const drum = 0.09 * Math.max(0, beat * way);
      raise(beast, way, inFront(beast, 0.56 + drum, 0.74 + drum, 0.17 * way), up, 0.8);
    }
  },
  { call: "boast", upright: true },
);
const PRANCE = gesture(
  2.8,
  (t, into, beast) => {
    into.nod += (0.24 + 0.12 * Math.sin(t * Math.PI * 6)) * held(t);
    into.tail += held(t);
    for (const way of [-1, 1] as const) {
      const up = Math.max(0, Math.sin(t * Math.PI * 4) * way) * held(t, 0.1);
      raise(beast, way, fromFoot(beast, way, 0.1 * up, 0.24 * up), Math.min(1, up * 4), 0.9 * up);
    }
  },
  { call: "boast", upright: true },
);
const CROW = gesture(
  2.6,
  (t, into, _, way) => {
    into.nod += 0.5 * held(t, 0.15);
    into.gape += (0.35 + 0.35 * Math.sin(t * 2.6 * 16) ** 2) * held(t, 0.2);
    into.turn += 0.4 * way * Math.sin(t * Math.PI * 2) * held(t);
    into.tail += held(t);
  },
  { call: "boast" },
);
export const PRIDE: Record<Style, Gesture> = {
  cat: LORDLY,
  ape: REAR_UP,
  tusker: TRUMPET,
  hoof: PRANCE,
  dart: CROW,
};

const SHAKEN: Record<Style, number> = { cat: 1, ape: 0.75, tusker: 0, hoof: 0.6, dart: 1 };
const SHAKE = gesture(
  1.9,
  (t, into, { species }) => {
    const strong = between(0.1, 0.3, t) * (1 - between(0.55, 0.95, t));
    into.shiver += SHAKEN[species.style] * strong;
    into.nod -= 0.16 * strong;
    into.low += 0.1 * strong;
    into.ears += 0.3 * Math.sin(t * 44) * strong;
  },
  { upright: true },
);
const FLICK = gesture(1.4, (t, into) => {
  const strong = held(t, 0.2);
  into.turn += 0.34 * Math.sin(t * Math.PI * 9) * strong;
  into.ears += 0.5 * Math.cos(t * Math.PI * 9) * strong;
  into.nod -= 0.14 * strong;
});
export const DRYING: Record<Style, readonly Gesture[]> = {
  cat: [SHAKE, GROOM, FLICK],
  ape: [SHAKE, SCRATCH, FLICK],
  tusker: [FLAP, ROCK, TRUNK_SEARCH],
  hoof: [SHAKE, EARS, FLANK_NIBBLE, FLICK],
  dart: [SHAKE, SKY, FLICK],
};

export const ROAR = gesture(4.6, () => undefined, { kin: "roar" });
const SHOWS: Record<Style, readonly Gesture[]> = {
  cat: [ROAR, LORDLY, GROWL, HISS],
  ape: [REAR_UP, BOB],
  tusker: [ROAR, FLAP],
  hoof: [PRANCE, TOSS, STAMP],
  dart: [CROW, HISS, WRIGGLE],
};
const turned = (moves: readonly Gesture[], by: number) => {
  const first = by % Math.max(1, moves.length);
  return [...moves.slice(first), ...moves.slice(0, first)];
};
export const tauntOf = (kind: PieceKind, side: Side, style: Style, turn: number): Gesture[] => {
  const shows = SHOWS[style];
  const seen = new Set(shows.map(moveOf));
  const rest = [...habitsOf(kind, side), ...CROSS[style], ...DRYING[style]].filter((move) => {
    const known = seen.has(moveOf(move));
    seen.add(moveOf(move));
    return !known;
  });
  return [...turned(shows, turn), ...turned(rest, turn)];
};

export function relax({ act }: Beast, keep: number) {
  act.reach *= keep;
  act.dive *= keep;
  for (const name of ["foreL", "foreR"] as const) act.paws[name].weight *= keep;
}

export function compose({ act }: Beast) {
  act.reach = act.dive = 0;
  for (const name of ["foreL", "foreR"] as const) {
    const paw = act.paws[name];
    paw.weight = paw.curl = paw.lined = paw.across = 0;
    paw.normal.set(0, 1, 0);
  }
}
