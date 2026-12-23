import type * as THREE from "three/webgpu";
import { Fn, mrt, positionLocal, positionPrevious, vec4 } from "three/tsl";

export const swaying = (shaped: THREE.Node<"vec3">): THREE.Node<"vec3"> =>
  Fn(() => {
    positionLocal.assign(shaped);
    positionPrevious.assign(positionLocal);
    return positionLocal;
  })();

export const leavesNoMotion = mrt({ velocity: vec4(0) });
