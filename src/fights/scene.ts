import type { Beast } from "../animals/beast.ts";
import { between, ease } from "../animals/blend.ts";
import type { Blood } from "../render/blood.ts";
import type { BoardView } from "../render/contracts.ts";

export type Script = Generator<undefined, void, number>;

export interface Clash {
  hunter: Beast;
  prey: Beast;
  square: { x: number; z: number };
  board: BoardView;
  blood: Blood;
}

export function* over(seconds: number, each: (share: number, dt: number) => void): Script {
  for (let past = 0; past < seconds;) {
    const dt = yield;
    past += dt;
    each(Math.min(1, past / seconds), dt);
  }
}

export function* until(done: (dt: number) => boolean, longest: number): Script {
  let dt = 0;
  for (let past = 0; !done(dt) && past < longest; past += dt) dt = yield;
}

export const headingTo = (from: { x: number; z: number }, to: { x: number; z: number }) =>
  Math.atan2(-(to.z - from.z), to.x - from.x);

export function* buried(prey: Beast, board: BoardView): Script {
  const at = prey.limp.point("mid").clone();
  const { group } = prey.animal;
  const unit = prey.species.size * prey.species.scale;
  const from = group.position.y;
  let pressed = 0;
  yield* over(3.4, (t) => {
    prey.animal.wear.overgrown = ease(t * 1.5);
    group.position.y = from - between(0.35, 1, t) * 0.62 * unit;
    if (t < pressed || t > 0.7) return;
    pressed += 0.2;
    board.step(at.x, at.z, 0.6 * unit, 0.4);
  });
  prey.animal.dispose();
}
