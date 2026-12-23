import { readFileSync } from "node:fs";
import * as THREE from "three/webgpu";
import type { Noise } from "../sound/noises.ts";
import type { Animal } from "./animal.ts";
import { type Beast, createBeast } from "./beast.ts";
import {
  type Species,
  elephant,
  lion,
  lioness,
  mandrill,
  meerkat,
  mongoose,
  okapi,
} from "./species.ts";

export const DT = 1 / 60;
export const KINDS = {
  lion: "pride_lion",
  lioness: "outcast_lioness",
  elephant: "pride_elephant",
  mandrill: "outcast_mandrill",
  okapi: "pride_okapi",
  meerkat: "pride_meerkat",
  mongoose: "outcast_mongoose",
} as const;
export const SPECIES: Record<keyof typeof KINDS, Species> = {
  lion,
  lioness,
  elephant,
  mandrill,
  okapi,
  meerkat,
  mongoose,
};
export type Kind = keyof typeof KINDS;

interface Node {
  name: string;
  translation?: [number, number, number];
  children?: number[];
}

function skeleton(name: string): Map<string, THREE.Bone> {
  const file = readFileSync(new URL(`../../public/assets/jungle/${name}.glb`, import.meta.url));
  const { nodes } = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))) as {
    nodes: Node[];
  };
  const bones = new Map<string, THREE.Bone>();
  const grow = (index: number, parent: THREE.Bone | null) => {
    const node = nodes[index];
    if (!node) return;
    const bone = new THREE.Bone();
    bone.name = node.name;
    bone.position.set(...(node.translation ?? [0, 0, 0]));
    bone.userData["rest"] = bone.position.clone();
    parent?.add(bone);
    bones.set(node.name, bone);
    for (const child of node.children ?? []) grow(child, bone);
  };
  grow(
    nodes.findIndex((node) => node.name === "hips"),
    null,
  );
  return bones;
}

export const bumpy = (x: number, z: number) => 0.05 * Math.sin(x * 1.7) * Math.cos(z * 1.3);

export function beastOn(
  heightAt: (x: number, z: number) => number,
  { crouch = 0, kind = "lion" }: { crouch?: number; kind?: Kind } = {},
) {
  const group = new THREE.Group();
  const bones = skeleton(KINDS[kind]);
  const hips = bones.get("hips");
  if (hips) group.add(hips);
  const steps: number[] = [];
  const heard: { noise: Noise; loud: number; cut: boolean }[] = [];
  const restOf = (name: string) => {
    const at = new THREE.Vector3();
    for (let bone = bones.get(name); bone; bone = bones.get(bone.parent?.name ?? ""))
      at.add(bone.userData["rest"] as THREE.Vector3);
    return at;
  };
  const stains = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)];
  const animal = {
    group,
    bones,
    wear: { wind: new THREE.Vector3(), stains, overgrown: 0, lit: 0 },
    restOf,
    dispose: () => group.removeFromParent(),
    face: () => undefined,
  } as unknown as Animal;
  const beast = createBeast(
    animal,
    SPECIES[kind],
    { heightAt, step: (x) => steps.push(x) },
    { crouch, headDrop: crouch * 0.3, phase: 0.2, voice: 1 },
    {
      hear: (noise, _at, loud) => {
        const sound = { noise, loud, cut: false };
        heard.push(sound);
        return () => {
          sound.cut = true;
        };
      },
    },
  );
  return { beast, bones, group, steps, heard };
}

export function run(beast: Beast, seconds: number, each: () => void = () => undefined) {
  for (let i = 0; i < seconds / DT; i++) {
    beast.update(DT);
    each();
  }
}
