import * as THREE from "three/webgpu";
import { createAnimal } from "./animals/animal.ts";
import { type Lion, createLion } from "./animals/lion.ts";
import { loadAnimal } from "./animals/model.ts";
import { pathsApart } from "./board/paths.ts";
import { pickBody } from "./board/pick.ts";
import { squareAt, squareCenter } from "./board/squares.ts";
import type { BoardView } from "./render/contracts.ts";

const APART = 1.7;

export interface Standoff {
  lions: readonly [Lion, Lion];
  press: (ray: THREE.Ray, square: number | null) => void;
  update: (dt: number, camera: THREE.PerspectiveCamera, pixels: number) => void;
}

export async function createStandoff(
  scene: THREE.Scene,
  board: BoardView,
  onProgress: (share: number) => void,
): Promise<Standoff> {
  const base = `${import.meta.env.BASE_URL}assets/jungle/`;
  let done = 0;
  const arrived = () => {
    done += 1;
    onProgress(done / 6);
  };
  const [pride, outcast] = await Promise.all([
    loadAnimal(base, "pride_lion", arrived),
    loadAnimal(base, "outcast_lion", arrived),
  ]);
  const lions: [Lion, Lion] = [
    createLion(createAnimal(pride, board.leaves), board, { crouch: 0, headDrop: 0, phase: 0.1 }),
    createLion(createAnimal(outcast, board.leaves), board, {
      crouch: 1,
      headDrop: 0.3,
      phase: 0.6,
    }),
  ];
  lions[0].put(1, 3, Math.PI / 2, true);
  lions[1].put(1, -1, -Math.PI / 2, false);
  for (const lion of lions) scene.add(lion.animal.group);
  const eyes = lions.map(() => new THREE.Vector3());
  const goals: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  const lit: number[] = [];
  let chosen = 0;
  let quiet = 7;
  let next = 1;
  let glowing = "";

  const other = (lion: Lion) => (lion === lions[0] ? lions[1] : lions[0]);
  return {
    lions,
    press: (ray, square) => {
      const hit = pickBody(
        ray,
        lions.map(({ animal: { group } }) => ({
          x: group.position.x,
          z: group.position.z,
          heading: group.rotation.y,
          tall: 1.7,
          reach: 0.9,
          girth: 0.62,
        })),
      );
      if (hit !== null) {
        chosen = hit;
        lions[hit]?.roar();
        quiet = 12;
        return;
      }
      const lion = lions[chosen];
      if (square === null || !lion) return;
      const spot = squareCenter(square);
      const rival = other(lion);
      const there = rival.goalOr(goals[1]);
      const clear = pathsApart(
        lion.animal.group.position,
        spot,
        rival.animal.group.position,
        there,
      );
      if (clear < APART) return;
      lion.walkTo(spot.x, spot.z, Math.atan2(-(there.z - spot.z), there.x - spot.x));
    },
    update: (dt, camera, pixels) => {
      quiet -= dt;
      if (quiet < 0 && !lions.some((lion) => lion.isBusy())) {
        lions[next]?.roar();
        next = 1 - next;
        quiet = 11 + next * 5;
      }
      lions.forEach((lion, i) => {
        const target = eyes[1 - i];
        if (target) lion.watch(target.copy(other(lion).animal.group.position).setY(1.45));
      });
      for (const lion of lions) {
        lion.update(dt);
        lion.animal.face(camera, pixels);
      }
      lit.length = 0;
      lions.forEach((lion, i) => {
        const goal = lion.goalOr(goals[i === 0 ? 0 : 1]);
        const square = lion.isWalking() ? squareAt(goal.x, goal.z) : null;
        if (square !== null) lit.push(square);
      });
      if (String(lit) !== glowing) {
        glowing = String(lit);
        board.setGlow(lit);
      }
    },
  };
}
