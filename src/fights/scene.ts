import * as THREE from "three/webgpu";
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
  bury: () => boolean;
  hurry?: number;
  chased?: boolean;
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

export function wounded({ hunter, prey }: Clash, noise: "bite" | "crack", at: THREE.Vector3) {
  hunter.sound(noise, 0.85, at);
  if (prey.isDown()) hunter.say("grip", 0.7);
  else prey.say("scream");
}

export const headingTo = (from: { x: number; z: number }, to: { x: number; z: number }) =>
  Math.atan2(-(to.z - from.z), to.x - from.x);

const depthOf = ({ species }: Beast, share: number) =>
  species.size * species.scale * species.bulk.tall * share;

export function* buried(beast: Beast, board: BoardView): Script {
  const { animal, act, limp } = beast;
  const at = beast.isDown() ? limp.point("mid").clone() : beast.spot(new THREE.Vector3());
  const depth = depthOf(beast, beast.isDown() ? 0.45 : 1.05);
  let pressed = 0;
  beast.sound("rustle", 0.4);
  yield* over(3.4, (t) => {
    animal.wear.overgrown = ease(t * 1.5);
    act.sink = between(0.35, 1, t) * depth;
    if (t < pressed || t > 0.7) return;
    pressed += 0.2;
    board.step(at.x, at.z, depthOf(beast, 0.44), 0.4);
  });
  animal.dispose();
}

export function* mourned(beast: Beast, board: BoardView): Script {
  const { animal, act, limp } = beast;
  const { x, z } = limp.point("mid");
  board.step(x, z, depthOf(beast, 0.5), 1);
  board.partCanopy({ x, z });
  beast.sound("rustle", 0.3);
  yield* over(16, (t) => {
    animal.wear.overgrown = 0.45 * ease(t);
    act.sink = 0.07 * depthOf(beast, 1) * ease(t);
  });
}

export function* grown(beast: Beast, board: BoardView): Script {
  const { animal, act } = beast;
  const at = beast.spot(new THREE.Vector3());
  const depth = depthOf(beast, 1.05);
  board.step(at.x, at.z, depth * 0.4, 1);
  beast.sound("rustle", 0.4);
  act.sink = depth;
  animal.wear.overgrown = 1;
  yield* over(2.6, (t) => {
    act.sink = (1 - ease(t * 1.25)) * depth;
    animal.wear.overgrown = 1 - between(0.3, 1, t);
  });
}
