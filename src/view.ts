import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { BoardView } from "./render/contracts.ts";
import { createHull } from "./render/hull.ts";

const MIDDLE = [0, -2.4, 0] as const;
const HOME = new THREE.Vector3(0, -1.7, 0.7);
const CLEARANCE = 0.75;

export interface View {
  look: (cam: THREE.Vector3, at: THREE.Vector3) => void;
  update: () => void;
}

export function createView(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  board: BoardView,
): View {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.zoomToCursor = true;
  controls.minDistance = 2.2;
  controls.maxDistance = 48;
  controls.maxPolarAngle = Math.PI * 0.7;
  const hull = createHull(
    board.hull.map((shape) => {
      const position = shape.getAttribute("position");
      const cloud = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++)
        cloud.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
      return cloud;
    }),
    MIDDLE,
  );
  const low = new THREE.Vector3(-9, -6, -9);
  const high = new THREE.Vector3(9, 2.2, 9);
  return {
    look: (cam, at) => {
      camera.position.copy(cam);
      controls.target.copy(at);
      controls.update();
    },
    update: () => {
      controls.update();
      const far = camera.position.distanceTo(controls.target);
      controls.target.lerp(HOME, THREE.MathUtils.smoothstep(far, 20, 34) * 0.08);
      controls.target.clamp(low, high);
      if (hull.keepOut(camera.position, CLEARANCE)) camera.lookAt(controls.target);
    },
  };
}
