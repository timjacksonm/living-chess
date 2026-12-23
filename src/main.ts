import * as THREE from "three/webgpu";
import { squareAt } from "./board/squares.ts";
import { createPacer } from "./render/pacer.ts";
import { rehearse } from "./render/rehearsal.ts";
import { createStage } from "./render/stage.ts";
import { createCast, loadModels } from "./animals/cast.ts";
import { squareNamed } from "./chess/rules.ts";
import { keepGame, keepHabits, keepSeated, loadGame, loadHabits, wasSeated } from "./keepsake.ts";
import { createMatch } from "./match/match.ts";
import { createJungle } from "./themes/jungle/index.ts";
import { type Contest, createHud } from "./ui/hud.ts";
import { createSound } from "./sound/sound.ts";
import { turnAwayHandhelds, createVeil } from "./ui/veil.ts";
import { SEATS, createView } from "./view.ts";

const canvas = document.querySelector("canvas");
const curtain = document.querySelector<HTMLElement>("#veil");
if (!canvas || !curtain) throw new Error("index.html is missing the canvas or the veil");
const FETCHED = 0.35;
const PREPARED = 0.8;
const REHEARSED = 0.97;
await turnAwayHandhelds(curtain);
const veil = createVeil(curtain);
const stumble = () => {
  keepSeated(false);
  veil.fail();
};
window.addEventListener("error", stumble);

const habits = loadHabits();
const query = new URLSearchParams(window.location.search);
const load = async () => {
  const fetched = { jungle: 0, animals: 0 };
  const arrived = (part: keyof typeof fetched) => (share: number) => {
    fetched[part] = share;
    veil.reach(((fetched.jungle + fetched.animals) / 2) * FETCHED);
  };
  const raise = async () => {
    const stage = await createStage(canvas);
    const { renderer, scene } = stage;
    const season = query.get("weather");
    return { stage, board: await createJungle(renderer, scene, arrived("jungle"), season) };
  };
  const [{ stage, board }, models] = await Promise.all([
    raise(),
    loadModels(`${import.meta.env.BASE_URL}assets/jungle/`, arrived("animals")),
  ]);
  const sound = createSound(
    `${import.meta.env.BASE_URL}assets/sound/`,
    board.waterfall,
    habits.muted,
  );
  board.heardBy(sound);
  return { stage, board, sound, cast: createCast(models, board, board, sound) };
};
const { stage, board, sound, cast } = await load();
stage.compose(board.toSun, board.beams);

const vector = (name: string) => {
  const parts = query.get(name)?.split(",").map(Number);
  return parts?.length === 3 ? new THREE.Vector3(...parts) : null;
};
stage.resize(window.innerWidth, window.innerHeight);
const view = createView(stage.camera, canvas, board);
let saved = loadGame();
let seat = 0;
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
let pointing: { clientX: number; clientY: number } | null = null;
const facing = () => (habits.team === "pride" ? 1 : -1);
view.sit("title", facing(), true);
const [cam, at] = [vector("cam"), vector("at")];
if (cam && at) view.look(cam, at);

const match = createMatch(stage.scene, board, cast, habits, {
  changed: refresh,
  keep: (save) => {
    saved = save;
    keepGame(save);
  },
  mourn: view.mourn,
});
const settle = (wanted: number, atOnce = false) => {
  seat = wanted % SEATS.length;
  view.sit(SEATS[seat] ?? "chair", facing(), atOnce);
};
const adopt = ({ team, level, own }: Contest) => {
  Object.assign(habits, { team, level, own });
  keepHabits(habits);
  keepSeated(true);
  pointing = null;
};
const resume = (atOnce = false) => {
  if (!saved) return;
  adopt(saved);
  settle(0, atOnce);
  match.resume(saved);
};
const hud = createHud(document.body, {
  chooseSide: (team) => {
    Object.assign(habits, { team, own: null });
    keepHabits(habits);
    view.sit("title", facing());
    match.greet(team);
  },
  start: (contest) => {
    adopt(contest);
    const parading = !still.matches;
    match.start(contest, parading);
    seat = 0;
    if (parading) view.fly(facing(), match.begin);
    else settle(0);
  },
  resume: () => {
    resume();
  },
  quit: () => {
    pointing = null;
    keepSeated(false);
    match.quit();
    view.sit("title", facing());
  },
  undo: () => {
    match.undo();
    if (view.isMourning()) settle(seat);
  },
  hint: match.hint,
  taunt: match.taunt,
  promote: match.promote,
  setPace: (pace) => {
    habits.pace = pace;
    keepHabits(habits);
    refresh();
  },
  setMuted: (muted) => {
    habits.muted = muted;
    sound.setMuted(muted);
    keepHabits(habits);
    refresh();
  },
  turnView: () => {
    settle(seat + 1);
  },
});
function refresh() {
  hud.update({ ...match.state(), muted: habits.muted, saved: saved !== null });
}
refresh();
if (wasSeated()) resume(true);

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);
const touched = new THREE.Vector3();
const gaze = new THREE.Vector3();
const pressed = new THREE.Vector2();

const touch = ({ clientX, clientY }: { clientX: number; clientY: number }): number | null => {
  pointer.set((clientX / window.innerWidth) * 2 - 1, 1 - (clientY / window.innerHeight) * 2);
  ray.setFromCamera(pointer, stage.camera);
  return ray.ray.intersectPlane(floor, touched) ? squareAt(touched.x, touched.z) : null;
};

const nameUnder = (at: typeof pointing) => {
  const square = at && touch(at);
  canvas.style.cursor = match.point(at && ray.ray, square) ? "pointer" : "";
};

const hovering = (event: PointerEvent) =>
  event.pointerType !== "touch" && event.buttons === 0 ? event : null;

const strayed = ({ clientX, clientY }: PointerEvent) =>
  Math.hypot(clientX - pressed.x, clientY - pressed.y) > 6;

const skip = () => {
  if (!view.isFlying()) return;
  view.skip();
  pressed.setScalar(Infinity);
};
for (const input of ["pointerdown", "wheel"] as const)
  window.addEventListener(input, skip, { passive: true });
const MODIFIERS = ["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn"];
window.addEventListener("keydown", ({ key, repeat, ctrlKey, altKey, metaKey }) => {
  if (!repeat && !ctrlKey && !altKey && !metaKey && !MODIFIERS.includes(key)) skip();
});

canvas.addEventListener("pointermove", (event) => {
  if (event.buttons !== 0 && strayed(event)) nameUnder(null);
  touch(event);
  match.notice(ray.ray.intersectPlane(floor, touched) && gaze.copy(touched).setY(0.7));
  pointing = hovering(event);
});
canvas.addEventListener("pointerleave", (event) => {
  match.notice(null);
  if (event.pointerType === "touch") return;
  pointing = null;
  nameUnder(null);
});
canvas.addEventListener("pointercancel", () => {
  pointing = null;
  nameUnder(null);
});
canvas.addEventListener("pointerdown", (event) => {
  pressed.set(event.clientX, event.clientY);
  pointing = null;
  nameUnder(event);
});
canvas.addEventListener("pointerup", (event) => {
  pointing = hovering(event);
  if (strayed(event)) {
    nameUnder(pointing);
    return;
  }
  const square = touch(event);
  if (square !== null) board.step(touched.x, touched.z, 0.2, 1);
  match.press(ray.ray, square);
  nameUnder(pointing);
});

const resize = () => {
  stage.setPixelRatio(Math.min(2, Math.max(1, window.devicePixelRatio)));
  stage.resize(window.innerWidth, window.innerHeight);
  view.refit();
};
window.addEventListener("resize", resize);
const followScreen = () => {
  resize();
  const sharpness = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  sharpness.addEventListener("change", followScreen, { once: true });
};
followScreen();

const show = (dt: number, time: number) => {
  view.update(dt);
  sound.listen(stage.camera, board.weather.sky);
  board.face(stage.camera);
  board.update(dt);
  match.update(dt, stage.camera, stage.renderer.domElement.height * stage.detail());
  if (pointing) nameUnder(pointing);
  stage.render(time);
};

const between = (from: number, to: number) => (share: number) => {
  veil.reach(from + (to - from) * share);
};
const prepare = async () => {
  await stage.prepare(between(FETCHED, PREPARED));
  await rehearse(
    stage.renderer,
    () => {
      show(0, 0);
    },
    between(PREPARED, REHEARSED),
  );
};
await prepare();

const timer = new THREE.Timer();
const pacer = createPacer(stage.setDetail);
let drawn = 0;
let frames = 0;
let started = performance.now();
await stage.renderer.setAnimationLoop((now) => {
  timer.update(now);
  pacer.frame(now);
  const dt = Math.min(timer.getDelta(), 0.1);
  show(dt, timer.getElapsed());
  drawn += 1;
  frames += 1;
  if (drawn === 4)
    void stage
      .drawn()
      .then(veil.lift)
      .then(() => {
        window.removeEventListener("error", stumble);
        hud.wake();
        Object.assign(globalThis, { __ready: true });
      })
      .catch(stumble);
  if (now - started > 1000) {
    Object.assign(globalThis, {
      __stats: {
        fps: Math.round((frames * 1000) / (now - started)),
        triangles: stage.renderer.info.render.triangles,
        calls: stage.renderer.info.render.drawCalls,
        detail: stage.detail(),
      },
    });
    frames = 0;
    started = now;
  }
});
Object.assign(globalThis, {
  __board: board,
  __stage: stage,
  __match: match,
  __hud: hud,
  __show: show,
  __play: (from: string, to: string) => {
    const sky = new THREE.Ray(new THREE.Vector3(0, 90, 0), new THREE.Vector3(0, 1, 0));
    match.press(sky, squareNamed(from));
    match.press(sky, squareNamed(to));
  },
  __look: (cam: [number, number, number], at: [number, number, number]) => {
    view.look(new THREE.Vector3(...cam), new THREE.Vector3(...at));
  },
});
