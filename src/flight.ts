import type { Vector3 } from "three/webgpu";

export interface Shot {
  cam: Vector3;
  at: Vector3;
}
type Point = readonly [number, number, number];
interface Key {
  time: number;
  cam: Point;
  at: Point;
}

export interface Flight {
  length: number;
  follow: (time: number, shot: Shot) => void;
}

const COURSE: readonly Key[] = [
  { time: 0, cam: [0.8, 1.7, 0.9], at: [1.2, 1, 6.2] },
  { time: 3, cam: [-6.4, 1.6, 0.7], at: [-5.2, 0.9, 6.2] },
  { time: 4.7, cam: [-13, 4, 0.4], at: [-2.2, 0.5, 0] },
  { time: 6.4, cam: [-7.2, 1.8, -0.7], at: [-4.9, 0.9, -6.2] },
  { time: 10, cam: [6.2, 1.6, -0.8], at: [5.2, 0.9, -6.2] },
  { time: 11.7, cam: [14, 7, 1.5], at: [1.4, 0.4, -0.6] },
];
const HEIGHT = 1;
const LEVEL = 3;
const HOMEWARD = 3;
const FAR = 6;
const OVER = 6.5;
const DIVE = { quickest: 1.4, pace: 6, turn: 1 };

const pointOf = ({ x, y, z }: Vector3): Point => [x, y, z];

function approach({ cam, at }: Shot, [x, y, z]: Point, [aimX, aimY, aimZ]: Point): Key[] {
  const far = Math.hypot(cam.x - x, cam.y - y, cam.z - z);
  const [seen, sought] = [
    [at.x - cam.x, at.z - cam.z],
    [aimX - x, aimZ - z],
  ].map(([east = 0, south = 0]) => Math.atan2(east, south));
  const turn = Math.abs(Math.sin(((seen ?? 0) - (sought ?? 0)) / 2)) * Math.PI;
  const lasting = Math.max(DIVE.quickest, Math.min(far / DIVE.pace, 3), turn / DIVE.turn);
  const start = { time: -lasting, cam: pointOf(cam), at: pointOf(at) };
  if (far < FAR) return [start];
  const above: Point = [(cam.x + x) / 2, Math.max(OVER, (cam.y + y) / 2), (cam.z + z) / 2];
  const between: Point = [(at.x + aimX) / 2, (at.y + aimY) / 2, (at.z + aimZ) / 2];
  return [start, { time: -lasting / 2, cam: above, at: between }];
}

export function planFlight(from: Shot, facing: 1 | -1, seat: Shot): Flight {
  const turned = ([x, y, z]: Point): Point => [x * facing, y, z * facing];
  const course = COURSE.map(({ time, cam, at }) => ({ time, cam: turned(cam), at: turned(at) }));
  const [first] = course;
  const last = course.at(-1);
  if (!first || !last) throw new Error("the flight has no course");
  const keys: Key[] = [
    ...approach(from, first.cam, first.at),
    ...course,
    { time: last.time + HOMEWARD, cam: pointOf(seat.cam), at: pointOf(seat.at) },
  ];
  const begun = keys[0]?.time ?? 0;

  const slope = (part: "cam" | "at", index: number, axis: 0 | 1 | 2) => {
    const [before, here, after] = [keys[index - 1], keys[index], keys[index + 1]];
    if (!before || !here || !after) return 0;
    const mean = (after[part][axis] - before[part][axis]) / (after.time - before.time);
    if (axis !== HEIGHT) return mean;
    const came = (here[part][axis] - before[part][axis]) / (here.time - before.time);
    const goes = (after[part][axis] - here[part][axis]) / (after.time - here.time);
    const most = came * goes <= 0 ? 0 : LEVEL * Math.min(Math.abs(came), Math.abs(goes));
    return Math.max(-most, Math.min(most, mean));
  };

  const steer = (into: Vector3, part: "cam" | "at", index: number, time: number) => {
    const [a, b] = [keys[index], keys[index + 1]];
    if (!a || !b) return;
    const span = b.time - a.time;
    const t = (time - a.time) / span;
    const bend = (axis: 0 | 1 | 2) =>
      a[part][axis] * (1 + 2 * t) * (1 - t) ** 2 +
      slope(part, index, axis) * span * t * (1 - t) ** 2 +
      b[part][axis] * t * t * (3 - 2 * t) +
      slope(part, index + 1, axis) * span * t * t * (t - 1);
    into.set(bend(0), bend(1), bend(2));
  };

  const length = last.time + HOMEWARD - begun;
  return {
    length,
    follow: (time, shot) => {
      const now = Math.min(length, Math.max(0, time)) + begun;
      const next = keys.findIndex((key) => key.time > now);
      const index = (next < 0 ? keys.length - 1 : next) - 1;
      steer(shot.cam, "cam", index, now);
      steer(shot.at, "at", index, now);
    },
  };
}
