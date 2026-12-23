const FULL = Math.PI * 2;

export interface Course {
  x: number;
  z: number;
  angle: number;
}

export interface Route {
  long: number;
  at: (gone: number) => Course;
}

const around = (angle: number) => {
  const turned = ((angle % FULL) + FULL) % FULL;
  return turned > FULL - 1e-6 ? 0 : turned;
};

const along = ({ x, z, angle }: Course, far: number): Course => ({
  x: x + Math.cos(angle) * far,
  z: z + Math.sin(angle) * far,
  angle,
});

const centerOf = ({ x, z, angle }: Course, side: number, radius: number) => ({
  x: x - Math.sin(angle) * side * radius,
  z: z + Math.cos(angle) * side * radius,
});

const swung = (from: Course, side: number, radius: number, far: number): Course => {
  const center = centerOf(from, side, radius);
  const angle = from.angle + (side * far) / radius;
  return {
    x: center.x + Math.sin(angle) * side * radius,
    z: center.z - Math.cos(angle) * side * radius,
    angle,
  };
};

function join(from: Course, to: Course, radius: number, first: number, last: number): Route | null {
  const [a, b] = [centerOf(from, first, radius), centerOf(to, last, radius)];
  const apart = Math.hypot(b.x - a.x, b.z - a.z);
  const crossed = first === last ? 0 : 2 * radius;
  if (apart < crossed || apart < 1e-6) return null;
  const angle = Math.atan2(b.z - a.z, b.x - a.x) + first * Math.asin(crossed / apart);
  const opening = around(first * (angle - from.angle)) * radius;
  const straight = Math.sqrt(apart ** 2 - crossed ** 2);
  const closing = around(last * (to.angle - angle)) * radius;
  const out = swung(from, first, radius, opening);
  const back = along(out, straight);
  return {
    long: opening + straight + closing,
    at: (gone) => {
      if (gone < opening) return swung(from, first, radius, gone);
      if (gone < opening + straight) return along(out, gone - opening);
      return swung(back, last, radius, gone - opening - straight);
    },
  };
}

export function routeBetween(from: Course, to: Course, radius: number): Route {
  const sides = [-1, 1];
  const routes = sides.flatMap((first) =>
    sides.flatMap((last) => join(from, to, radius, first, last) ?? []),
  );
  const [best] = routes.sort((a, b) => a.long - b.long);
  return best ?? { long: 0, at: () => from };
}

export function routeThrough(stops: readonly Course[], radius: number): Route {
  const legs = stops.slice(1).map((stop, i) => routeBetween(stops[i]!, stop, radius));
  return {
    long: legs.reduce((sum, { long }) => sum + long, 0),
    at: (gone) => {
      let left = gone;
      for (const leg of legs.slice(0, -1)) {
        if (left < leg.long) return leg.at(left);
        left -= leg.long;
      }
      return legs.at(-1)!.at(left);
    },
  };
}
