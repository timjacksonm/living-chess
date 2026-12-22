import * as THREE from "three/webgpu";
import type { Beast } from "../animals/beast.ts";
import type { Body } from "../board/pick.ts";

const TRUNK = 0.9;
const NECK = 0.8;
const LEGS = 0.5;

export function outlineOf({ species, animal: { bones } }: Beast): Body {
  const joint = (name: string) => {
    const at = new THREE.Vector3();
    const bone = bones.get(name);
    return bone ? at.setFromMatrixPosition(bone.matrixWorld) : at;
  };
  const pair = (name: string) => joint(`${name}_L`).lerp(joint(`${name}_R`), 0.5);
  const girth = species.bulk.girth * species.size * species.scale;
  const [hips, chest] = [joint("hips"), joint("chest")];
  return [
    { from: hips, to: chest, thick: girth * TRUNK },
    { from: chest, to: joint("head"), thick: girth * NECK },
    { from: chest, to: pair("hand"), thick: girth * LEGS },
    { from: hips, to: pair("foot"), thick: girth * LEGS },
  ];
}
