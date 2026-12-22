const AROUND = 96;
const RISES = 48;

export interface Hull {
  reachAt: (x: number, y: number, z: number) => number;
  keepOut: (at: { x: number; y: number; z: number }, margin: number) => boolean;
}

function fill(reach: Float32Array) {
  while (reach.includes(0) && reach.some((far) => far > 0)) {
    const before = reach.slice();
    const known = (turn: number, rise: number) =>
      rise < 0 || rise >= RISES ? 0 : (before[rise * AROUND + ((turn + AROUND) % AROUND)] ?? 0);
    for (let rise = 0; rise < RISES; rise++) {
      for (let turn = 0; turn < AROUND; turn++) {
        if (known(turn, rise) > 0) continue;
        reach[rise * AROUND + turn] = Math.max(
          known(turn - 1, rise),
          known(turn + 1, rise),
          known(turn, rise - 1),
          known(turn, rise + 1),
        );
      }
    }
  }
  for (const pole of [0, RISES - 1]) {
    const row = reach.subarray(pole * AROUND, (pole + 1) * AROUND);
    row.fill(Math.max(...row));
  }
}

export function createHull(
  clouds: readonly ArrayLike<number>[],
  middle: readonly [number, number, number],
): Hull {
  const reach = new Float32Array(AROUND * RISES);
  const [mx, my, mz] = middle;
  const place = (x: number, y: number, z: number): [number, number, number] => {
    const [dx, dy, dz] = [x - mx, y - my, z - mz];
    const far = Math.hypot(dx, dy, dz);
    const turn = ((Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1) * AROUND;
    const rise = (Math.asin(far > 0 ? dy / far : 0) / Math.PI + 0.5) * (RISES - 1);
    return [turn, rise, far];
  };
  for (const cloud of clouds) {
    for (let i = 0; i + 2 < cloud.length; i += 3) {
      const [turn, rise, far] = place(cloud[i] ?? 0, cloud[i + 1] ?? 0, cloud[i + 2] ?? 0);
      const cell = Math.round(rise) * AROUND + (Math.round(turn) % AROUND);
      reach[cell] = Math.max(reach[cell] ?? 0, far);
    }
  }
  fill(reach);
  const at = (turn: number, rise: number) =>
    reach[
      Math.min(RISES - 1, Math.max(0, rise)) * AROUND + (((turn % AROUND) + AROUND) % AROUND)
    ] ?? 0;
  const reachAt = (x: number, y: number, z: number) => {
    const [turn, rise] = place(x, y, z);
    const [t, r] = [Math.floor(turn), Math.floor(rise)];
    const [u, v] = [turn - t, rise - r];
    const low = at(t, r) * (1 - u) + at(t + 1, r) * u;
    const high = at(t, r + 1) * (1 - u) + at(t + 1, r + 1) * u;
    return low * (1 - v) + high * v;
  };
  return {
    reachAt,
    keepOut: (point, margin) => {
      const [dx, dy, dz] = [point.x - mx, point.y - my, point.z - mz];
      const far = Math.max(1e-4, Math.hypot(dx, dy, dz));
      const least = reachAt(point.x, point.y, point.z) + margin;
      if (far >= least) return false;
      const k = least / far;
      point.x = mx + dx * k;
      point.y = my + dy * k;
      point.z = mz + dz * k;
      return true;
    },
  };
}
