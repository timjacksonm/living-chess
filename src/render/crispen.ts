import type * as THREE from "three/webgpu";
import {
  Fn,
  exp2,
  float,
  ivec2,
  max,
  min,
  screenCoordinate,
  screenSize,
  textureLoad,
  vec2,
} from "three/tsl";

const EDGE = 2;
const STRONGEST = 0.25 - 1 / 16;

export const crispen = (picture: THREE.TextureNode, softness: number): THREE.Node<"vec3"> =>
  Fn(() => {
    const at = ivec2(screenCoordinate.xy.clamp(vec2(EDGE), screenSize.sub(EDGE + 1))).toVar();
    const read = (x: number, y: number) =>
      textureLoad(picture.value, at.add(ivec2(x, y))).rgb.toVar();
    const center = read(0, 0);
    const [up, left, right, down] = [read(0, -1), read(-1, 0), read(1, 0), read(0, 1)] as const;
    const darkest = min(min(up, left), min(right, down)).toVar();
    const brightest = max(max(up, left), max(right, down)).toVar();
    const roomBelow = min(darkest, center).div(brightest.mul(4).max(1e-5));
    const roomAbove = float(1).sub(max(brightest, center)).div(darkest.mul(4).sub(4).min(-1e-5));
    const room = max(roomBelow.negate(), roomAbove);
    const lobe = max(float(-STRONGEST), max(room.r, max(room.g, room.b)).min(0)).mul(
      exp2(float(-softness)),
    );
    return up.add(left).add(right).add(down).mul(lobe).add(center).div(lobe.mul(4).add(1)).max(0);
  })();
