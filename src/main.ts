import * as THREE from "three/webgpu";
import { squareAt } from "./board/squares.ts";
import { createPacer } from "./render/pacer.ts";
import { createStage } from "./render/stage.ts";
import { createStandoff } from "./standoff.ts";
import { createJungle } from "./themes/jungle/index.ts";
import { createView } from "./view.ts";

const canvas = document.querySelector("canvas");
const veil = document.querySelector<HTMLElement>("#veil");
if (!canvas || !veil) throw new Error("index.html is missing the canvas or the veil");

const load = async () => {
  const stage = await createStage(canvas);
  const progress = (share: number) => {
    veil.style.setProperty("--share", String(share));
  };
  const board = await createJungle(stage.renderer, stage.scene, (share) => {
    progress(share * 0.85);
  });
  const standoff = await createStandoff(stage.scene, board, (share) => {
    progress(0.85 + share * 0.15);
  });
  return { stage, board, standoff };
};
const { stage, board, standoff } = await load().catch((reason: unknown) => {
  veil.classList.add("failed");
  throw reason;
});
stage.compose(board.toSun, board.sunlight);

const query = new URLSearchParams(window.location.search);
const vector = (name: string, fallback: [number, number, number]) => {
  const parts = query.get(name)?.split(",").map(Number);
  const [x, y, z] = parts?.length === 3 ? (parts as [number, number, number]) : fallback;
  return new THREE.Vector3(x, y, z);
};

const view = createView(stage.camera, canvas, board);
view.look(vector("cam", [7.4, 4.1, 9.2]), vector("at", [0.9, 0.7, 0.9]));

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);
const touched = new THREE.Vector3();
const pressed = new THREE.Vector2();

const touch = (event: PointerEvent): number | null => {
  pointer.set(
    (event.clientX / window.innerWidth) * 2 - 1,
    1 - (event.clientY / window.innerHeight) * 2,
  );
  ray.setFromCamera(pointer, stage.camera);
  return ray.ray.intersectPlane(floor, touched) ? squareAt(touched.x, touched.z) : null;
};

canvas.addEventListener("pointerdown", (event) => {
  pressed.set(event.clientX, event.clientY);
});
canvas.addEventListener("pointerup", (event) => {
  if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) return;
  const square = touch(event);
  if (square !== null) board.step(touched.x, touched.z, 0.2, 1);
  standoff.press(ray.ray, square);
});

const resize = () => {
  stage.resize(window.innerWidth, window.innerHeight);
};
window.addEventListener("resize", resize);
resize();

const timer = new THREE.Timer();
const pacer = createPacer(stage.setPixelRatio, window.devicePixelRatio);
let drawn = 0;
let frames = 0;
let started = performance.now();
await stage.renderer.setAnimationLoop((now) => {
  timer.update(now);
  pacer.frame(now);
  const dt = Math.min(timer.getDelta(), 0.1);
  view.update();
  board.update(dt);
  standoff.update(dt, stage.camera, stage.renderer.domElement.height);
  stage.render(timer.getElapsed());
  drawn += 1;
  frames += 1;
  if (drawn === 4) {
    veil.classList.add("gone");
    Object.assign(globalThis, { __ready: true });
  }
  if (now - started > 1000) {
    Object.assign(globalThis, {
      __stats: {
        fps: Math.round((frames * 1000) / (now - started)),
        triangles: stage.renderer.info.render.triangles,
        calls: stage.renderer.info.render.drawCalls,
      },
    });
    frames = 0;
    started = now;
  }
});
Object.assign(globalThis, {
  __board: board,
  __stage: stage,
  __standoff: standoff,
  __look: (cam: [number, number, number], at: [number, number, number]) => {
    view.look(new THREE.Vector3(...cam), new THREE.Vector3(...at));
  },
});
