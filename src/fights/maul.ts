import * as THREE from "three/webgpu";
import { between, clamp, ease, lerp } from "../animals/blend.ts";
import { GRAVITY } from "../animals/limp.ts";
import { createDuel } from "./duel.ts";
import { savage } from "./pounce.ts";
import { type Clash, type Script, until } from "./scene.ts";
import { type Fore, LANDS, guard, swipe } from "./swipe.ts";

const REARED = 0.4;
const FAR = 0.62;
const FLOWN = 0.4;
const BESIDE = 1.02;

export function* maul(clash: Clash): Script {
  const duel = createDuel(clash);
  const { hunter, prey, unit, preyUnit, way, side, there } = duel;
  const { act } = hunter;
  const { limp } = prey;
  const { arm } = duel.build(hunter);
  const bed = duel.chased ? there.clone() : duel.square;
  const spot = new THREE.Vector3();
  const mark = new THREE.Vector3();
  const aside = way.x * there.z - way.z * there.x > 0 ? 1 : -1;
  const hand: Fore = aside > 0 ? "foreL" : "foreR";
  const other: Fore = aside > 0 ? "foreR" : "foreL";

  yield* duel.approach({ stop: 1.7 * unit, turn: Math.PI, low: 0.25, haste: 2 });
  const aim = () => {
    if (!prey.isDown()) prey.at("neck1", mark).addScaledVector(way, -0.12 * preyUnit);
  };
  aim();
  const from = hunter.spot(new THREE.Vector3());
  const near = there.clone().addScaledVector(way, -FAR * arm);
  const { low } = act;
  const paws = [act.paws[hand], act.paws[other]] as const;
  for (const [i, paw] of paws.entries()) paw.at.copy(hunter.feet[i === 0 ? 0 : 1]?.at ?? from);
  yield* duel.play(0.5, (t, dt) => {
    aim();
    const up = ease(t);
    act.gape = 0.95 * ease(t * 2);
    act.snarl = 1;
    act.pitch = REARED * up;
    act.low = lerp(low, 0.2, up);
    for (const name of [hand, other]) guard(hunter, name, mark, arm, 1 - Math.exp(-dt * 16));
    for (const paw of paws) paw.weight = between(0, 0.3, t);
    hunter.drive(lerp(from.x, near.x, 0.4 * up), lerp(from.z, near.z, 0.4 * up), duel.facing);
  });
  const landing = duel.within(
    there
      .clone()
      .addScaledVector(way, 0.3 * unit)
      .addScaledVector(side, aside * 0.55 * unit),
  );
  let struck = false;
  yield* duel.play(0.86, (t, dt) => {
    aim();
    const go = lerp(0.4, 1, ease(t * 1.9));
    hunter.drive(lerp(from.x, near.x, go), lerp(from.z, near.z, go), duel.facing);
    const back = between(0, 0.4, t) * (1 - between(0.44, 0.6, t));
    const through = between(0.46, 0.62, t) * (1 - between(0.75, 1, t));
    act.pitch = REARED + 0.1 * back - 0.3 * through;
    act.turn = aside * (0.3 * back - 0.4 * through);
    act.lean = aside * (-0.12 * back + 0.2 * through);
    act.low = 0.2 + 0.4 * through;
    swipe(hunter, hand, t, mark, arm);
    guard(hunter, other, mark, arm, 1 - Math.exp(-dt * 14));
    if (struck || t < LANDS) return;
    struck = true;
    spot.copy(side).multiplyScalar(aside).setY(0.5);
    duel.wound("crack", mark, 60, 2.2, spot, 0.7);
    duel.stain(prey, "chest", 1, 0.12);
    prey.drop();
    limp.launch(
      spot.set((landing.x - there.x) / FLOWN, (GRAVITY * FLOWN) / 2, (landing.z - there.z) / FLOWN),
    );
    for (const name of ["skull", "neck", "chest"] as const)
      limp.shove(name, side.x * aside * 2.2, 0.4, side.z * aside * 2.2);
  });
  hunter.release();
  hunter.spot(from);
  const raised = { pitch: act.pitch, low: act.low };
  yield* duel.play(0.3, (t) => {
    act.pitch = raised.pitch * (1 - ease(t));
    act.low = lerp(raised.low, 0.3, ease(t));
    act.turn = act.lean = 0;
  });
  clash.board.step(limp.point("mid").x, limp.point("mid").z, 0.35 * unit, 1);
  duel.measure();
  const far = Math.hypot(there.x - from.x, there.z - from.z);
  const step = clamp(far - BESIDE * unit, -0.6 * unit, far);
  hunter.walkTo(from.x + way.x * step, from.z + way.z * step, duel.facing, 2.2);
  yield* until((dt) => {
    limp.update(dt, 0.5);
    act.gape = 0.8;
    return !hunter.isWalking();
  }, 1.6);
  act.gape = 0.8;
  yield* savage(duel, bed);
}
