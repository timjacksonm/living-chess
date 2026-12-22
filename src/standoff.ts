import * as THREE from "three/webgpu";
import type { Beast } from "./animals/beast.ts";
import { loadCast } from "./animals/cast.ts";
import { pounce } from "./fights/pounce.ts";
import { type Script, buried } from "./fights/scene.ts";
import { createBlood } from "./render/blood.ts";
import { pathsApart } from "./board/paths.ts";
import { pickBody } from "./board/pick.ts";
import { squareAt, squareCenter } from "./board/squares.ts";
import type { BoardView } from "./render/contracts.ts";

const APART = 0.85;

export interface Standoff {
  beasts: () => readonly Beast[];
  hunt: (which: number) => void;
  press: (ray: THREE.Ray, square: number | null) => void;
  update: (dt: number, camera: THREE.PerspectiveCamera, pixels: number) => void;
}

export async function createStandoff(
  scene: THREE.Scene,
  board: BoardView,
  onProgress: (share: number) => void,
): Promise<Standoff> {
  const cast = await loadCast(
    `${import.meta.env.BASE_URL}assets/jungle/`,
    board,
    board,
    onProgress,
  );
  const king = cast.make("pride_lion", 0.1);
  const rival = cast.make("outcast_lion", 0.6);
  const pawns = [0.2, 0.45, 0.8].map((phase) => cast.make("outcast_mongoose", phase));
  let beasts = [king, rival, ...pawns];
  let fallen: Beast[] = [];
  const blood = createBlood(board);
  scene.add(blood.mesh);
  let scripts: Script[] = [];
  const play = (script: Script) => {
    script.next();
    scripts.push(script);
  };
  king.put(1, 3, Math.PI / 2, true);
  rival.put(1, -1, -Math.PI / 2, false);
  pawns.forEach((pawn, i) => {
    pawn.put(3 - i * 2 - (i > 0 ? 2 : 0), i === 1 ? -1 : 1, -Math.PI / 2, true);
  });
  for (const beast of beasts) scene.add(beast.animal.group);
  const eyes = beasts.map(() => new THREE.Vector3());
  const there = new THREE.Vector3();
  const lit: number[] = [];
  let chosen = 0;
  let quiet = 7;
  let next = 1;
  let glowing = "";
  let hunting = false;

  const hunt = (prey: Beast) => {
    const square = prey.spot(new THREE.Vector3());
    hunting = true;
    play(
      (function* (): Script {
        yield* pounce({ hunter: king, prey, square, board, blood });
        hunting = false;
        beasts = beasts.filter((beast) => beast !== prey);
        fallen = [...fallen, prey];
        yield* buried(prey, board);
        fallen = fallen.filter((beast) => beast !== prey);
      })(),
    );
  };

  return {
    beasts: () => beasts,
    hunt: (which) => {
      const prey = pawns[which];
      if (prey && !hunting && beasts.includes(prey)) hunt(prey);
    },
    press: (ray, square) => {
      if (hunting) return;
      const hit = pickBody(
        ray,
        beasts.map(({ species: { size, scale }, animal: { group } }) => ({
          x: group.position.x,
          z: group.position.z,
          heading: group.rotation.y,
          tall: 1.36 * size * scale,
          reach: 0.72 * size * scale,
          girth: 0.5 * size * scale,
        })),
      );
      if (hit !== null) {
        const touched = beasts[hit];
        if (touched && pawns.includes(touched)) {
          hunt(touched);
          return;
        }
        chosen = hit;
        touched?.roar();
        quiet = 12;
        return;
      }
      const walker = beasts[chosen];
      if (square === null || !walker) return;
      const goal = squareCenter(square);
      const free = beasts.every(
        (other) =>
          other === walker ||
          pathsApart(
            walker.animal.group.position,
            goal,
            other.animal.group.position,
            other.goalOr(there),
          ) >=
            APART * (walker.species.size + other.species.size),
      );
      if (!free) return;
      const foe = (walker === king ? rival : king).goalOr(there);
      walker.walkTo(goal.x, goal.z, Math.atan2(-(foe.z - goal.z), foe.x - goal.x));
    },
    update: (dt, camera, pixels) => {
      quiet -= dt;
      scripts = scripts.filter((script) => !script.next(dt).done);
      blood.update(dt);
      if (quiet < 0 && !hunting && !beasts.some((beast) => beast.isBusy())) {
        beasts[next]?.roar();
        next = 1 - next;
        quiet = 11 + next * 5;
      }
      beasts.forEach((beast, i) => {
        if (hunting) return;
        const foe = beast === king ? rival : king;
        const target = eyes[i];
        if (target) beast.watch(target.copy(foe.animal.group.position).setY(1.45));
      });
      for (const beast of [...beasts, ...fallen]) {
        beast.update(dt);
        beast.animal.face(camera, pixels);
      }
      lit.length = 0;
      for (const beast of beasts) {
        const goal = beast.goalOr(there);
        const square = !hunting && beast.isWalking() ? squareAt(goal.x, goal.z) : null;
        if (square !== null) lit.push(square);
      }
      if (String(lit) !== glowing) {
        glowing = String(lit);
        board.setGlow(lit);
      }
    },
  };
}
